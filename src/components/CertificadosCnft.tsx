import { useCallback, useEffect, useState } from 'react';
import { address } from '@solana/kit';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { NEGOCIO_INICIAL } from '../config/interfaz';
import { traducir, enlaceTransaccion } from '../solana/tx';
import { leerRegistro, type RegistroUI } from '../solana/lecturas';
import { HITOS, hitosPendientes, nombreCertificado, uriMetadata, type Emitido } from '../solana/certificados';
import { crearArbolPublico, crearColeccionCnft, emitirCnft, guardarConfigCnft, leerCertificadosCnft, leerConfigCnft, validarArbol, type ConfigCnft } from '../solana/reconocimientosCnft';

const enlaceCuenta = (dir: string) => 'https://explorer.solana.com/address/' + dir + '?cluster=devnet';
const corta = (dir: string) => dir.slice(0, 4) + '…' + dir.slice(-4);
type InfoArbol = { capacidad: number; emitidos: number; publico: boolean };

export function CertificadosCnft() {
  const wallet = useWallet();
  const { connection } = useConnection();
  const dueno = wallet.publicKey?.toBase58() ?? '';
  const [config, setConfig] = useState<ConfigCnft | null>(null);
  const [negocio, setNegocio] = useState(NEGOCIO_INICIAL);
  const [uri, setUri] = useState('');
  const [arbol, setArbol] = useState('');
  const [infoArbol, setInfoArbol] = useState<InfoArbol | null>(null);
  const [coleccionExistente, setColeccionExistente] = useState('');
  const [registro, setRegistro] = useState<RegistroUI | null>(null);
  const [emitidos, setEmitidos] = useState<Emitido[]>([]);
  const [wallets, setWallets] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);
  const [fase, setFase] = useState('');
  const [resultado, setResultado] = useState<{ texto: string; firma: string } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const c = dueno ? leerConfigCnft(dueno) : null;
    setConfig(c); setUri(c?.uri ?? ''); setArbol(c?.arbol ?? ''); setInfoArbol(null); setResultado(null); setError('');
  }, [dueno]);

  const cargar = useCallback(async () => {
    if (!dueno || !config) return;
    try {
      const r = await leerRegistro(negocio.trim(), address(dueno));
      setRegistro(r);
      setInfoArbol(await validarArbol(config.arbol, dueno));
      setEmitidos(r ? await leerCertificadosCnft(config.coleccion, r.direccion) : []);
    } catch (e) { setError(traducir(e)); }
  }, [dueno, config, negocio]);

  useEffect(() => { void cargar(); }, [cargar]);

  function actualizar(nueva: ConfigCnft | null) { guardarConfigCnft(dueno, nueva); setConfig(nueva); }
  const estado = { onEstado: (e: 'firma' | 'confirmacion') => setFase(e === 'firma' ? 'Revisa la solicitud en tu wallet…' : 'Esperando confirmación de la red…') };

  async function ejecutar(accion: () => Promise<{ texto: string; firma: string } | null>) {
    setOcupado(true); setError(''); setResultado(null); setFase('Preparando…');
    try { setResultado(await accion()); await cargar(); } catch (e) { setError(traducir(e)); } finally { setOcupado(false); setFase(''); }
  }

  const usarArbol = () => ejecutar(async () => { setInfoArbol(await validarArbol(arbol, dueno)); return null; });
  const crearArbol = () => ejecutar(async () => {
    const r = await crearArbolPublico(wallet, connection, estado);
    setArbol(r.arbol);
    setInfoArbol(await validarArbol(r.arbol, dueno));
    const costo = r.costoSol === null ? '' : ` Costo: ${r.costoSol.toFixed(6)} SOL.`;
    return { texto: `Árbol público creado (${r.arbol}).${costo}`, firma: r.firma };
  });
  const crear = (evento: React.FormEvent) => {
    evento.preventDefault();
    void ejecutar(async () => {
      const r = await crearColeccionCnft(wallet, connection, negocio, uri, estado);
      actualizar({ coleccion: r.coleccion, arbol: arbol.trim(), uri: r.uri });
      return { texto: 'Colección cNFT creada.', firma: r.firma };
    });
  };
  const usarColeccion = () => {
    try {
      actualizar({ coleccion: coleccionExistente.trim(), arbol: arbol.trim(), uri: uriMetadata(uri) });
      setColeccionExistente('');
    } catch (e) { setError(traducir(e)); }
  };
  const emitir = (idCliente: number, hito: number) => ejecutar(async () => {
    const r = await emitirCnft(wallet, connection, config!, negocio, idCliente, hito, wallets[idCliente + ':' + hito] ?? '', estado);
    const costo = r.costoSol === null ? '' : ` Costo: ${r.costoSol.toFixed(6)} SOL.`;
    const idTxt = r.id ? ` ID: ${r.id}.` : '';
    return { texto: `${nombreCertificado(hito)} emitido.${costo}${idTxt}`, firma: r.firma };
  });

  const pendientes = registro && config ? registro.clientes.flatMap((c) =>
    hitosPendientes(registro.direccion, c.idCliente, c.compras, emitidos).map((hito) => ({ cliente: c, hito }))) : [];
  const nombreDe = (id: number) => registro?.clientes.find((c) => c.idCliente === id)?.nombre ?? '#' + id;

  return <>
    <div className="section-heading"><div><p className="eyebrow">BUBBLEGUM V2 · cNFT COMPRIMIDOS</p><h2>Reconocimientos comprimidos</h2></div><span className="tag">Hitos: {HITOS.join(', ')} compras</span></div>
    {!wallet.publicKey ? <section className="panel"><p className="help">Conecta la wallet que es autoridad de tu registro.</p></section> : <>
      <div className="two-columns">
        <section className="panel">
          <div className="panel-heading"><h3>Configuración</h3><span className="small-note">Con firma</span></div>
          <label>Nombre del negocio<input value={negocio} onChange={(e) => setNegocio(e.target.value)} disabled={ocupado} /></label>
          {!config ? <>
            <label>Árbol de Merkle (dirección)<input value={arbol} onChange={(e) => { setArbol(e.target.value); setInfoArbol(null); }} placeholder="Dirección del árbol público" spellCheck={false} disabled={ocupado} /></label>
            <button className="button secondary" disabled={ocupado || !arbol.trim()} onClick={usarArbol}>Validar árbol</button>
            {infoArbol && <p className="help">Árbol {infoArbol.publico ? 'público' : 'propio'}: {infoArbol.emitidos.toLocaleString('es-MX')} de {infoArbol.capacidad.toLocaleString('es-MX')} hojas usadas.</p>}
            <form onSubmit={crear}><fieldset disabled={ocupado || !infoArbol}>
              <label>URL de la metadata (JSON público)<input value={uri} onChange={(e) => setUri(e.target.value)} placeholder="https://raw.githubusercontent.com/usuario/repo/main/metadata.json" spellCheck={false} required /><span className="help">Un enlace github.com/…/blob/… se convierte a raw.</span></label>
              <button className="button primary">{ocupado ? 'Creando…' : 'Crear colección'}</button>
            </fieldset></form>
            <details className="technical-details"><summary>Usar una colección que ya creaste</summary>
              <label>Dirección de la colección<input value={coleccionExistente} onChange={(e) => setColeccionExistente(e.target.value)} spellCheck={false} /></label>
              <button className="button secondary" disabled={ocupado || !coleccionExistente.trim() || !arbol.trim() || !uri.trim()} onClick={usarColeccion}>Usar esta colección</button>
            </details>
            <details className="technical-details"><summary>Crear un árbol público (lo hace el mentor una vez)</summary>
              <p className="help">Profundidad 14 y buffer 64: 16,384 cNFTs por ≈ 0.22 SOL de renta. Cualquier wallet podrá emitir en él.</p>
              <button className="button secondary" disabled={ocupado} onClick={crearArbol}>Crear árbol público</button>
            </details>
          </> : <>
            <p className="label">Colección</p><a href={enlaceCuenta(config.coleccion)} target="_blank" rel="noreferrer"><code className="address">{config.coleccion}</code></a>
            <p className="label">Árbol</p><a href={enlaceCuenta(config.arbol)} target="_blank" rel="noreferrer"><code className="address">{config.arbol}</code></a>
            {infoArbol && <p className="help">{infoArbol.emitidos.toLocaleString('es-MX')} de {infoArbol.capacidad.toLocaleString('es-MX')} hojas usadas.</p>}
            <button className="text-button" onClick={() => actualizar(null)}>Configurar otra colección o árbol</button>
          </>}
        </section>
        <section className="panel">
          <div className="panel-heading"><h3>Pendientes</h3><span className="small-note">Clientes que ya alcanzaron un hito</span></div>
          {!config ? <p className="help">Configura el árbol y la colección primero.</p> : !registro ? <p className="help">No se encontró el registro de “{negocio}” para esta wallet.</p> :
            pendientes.length === 0 ? <p className="help">No hay reconocimientos pendientes. Las ventas con wallet de reconocimiento los emiten automáticamente.</p> :
            pendientes.map(({ cliente, hito }) => <div key={cliente.idCliente + ':' + hito} className="two-fields">
              <label>{cliente.nombre} · {nombreCertificado(hito)}<input value={wallets[cliente.idCliente + ':' + hito] ?? ''} onChange={(e) => setWallets({ ...wallets, [cliente.idCliente + ':' + hito]: e.target.value })} placeholder="Wallet del cliente" spellCheck={false} autoComplete="off" disabled={ocupado} /></label>
              <button className="button" disabled={ocupado || !(wallets[cliente.idCliente + ':' + hito] ?? '').trim()} onClick={() => emitir(cliente.idCliente, hito)}>Emitir</button>
            </div>)}
        </section>
      </div>
      {ocupado && <p className="notice information" role="status">{fase}</p>}
      {resultado && <p className="notice success" role="status"><strong>{resultado.texto}</strong><br/><a href={enlaceTransaccion(resultado.firma)} target="_blank" rel="noreferrer">Ver transacción en Explorer</a></p>}
      {error && <p className="notice error" role="alert">{error}</p>}
      {config && <section className="panel">
        <div className="panel-heading"><h3>Emitidos (vía DAS API)</h3><button className="text-button" onClick={cargar} disabled={ocupado}>Actualizar</button></div>
        {emitidos.length === 0 ? <p className="help">Todavía no hay cNFTs en esta colección (puede tardar unos segundos en indexarse).</p> :
          <ul>{emitidos.map((e) => <li key={e.direccion}>{nombreCertificado(e.hito)} · {nombreDe(e.cliente)} → <code>{corta(e.owner)}</code> · ID: <a href={enlaceCuenta(e.direccion)} target="_blank" rel="noreferrer"><code>{corta(e.direccion)}</code></a></li>)}</ul>}
      </section>}
    </>}
    <aside className="explanation">
      <strong>Los cNFTs viven en un árbol de Merkle.</strong>
      <p>A diferencia de Metaplex Core, cada reconocimiento no crea una cuenta nueva: se guarda como hoja comprimida dentro del árbol y el indexador DAS reconstruye su historial y propiedad.</p>
    </aside>
  </>;
}
