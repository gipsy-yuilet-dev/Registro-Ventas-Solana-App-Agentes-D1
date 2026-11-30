import { useEffect, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { NEGOCIO_INICIAL } from '../config/interfaz';
import { traducir, enlaceTransaccion } from '../solana/tx';
import { crearTokenCashback, guardarConfig, leerConfig, saldoCashback, type ConfigCashback } from '../solana/lealtad';
import { RESERVA_INICIAL } from '../solana/cashback';

const formato = (valor: number) => valor.toLocaleString('es-MX', { maximumFractionDigits: 2 });
const enlaceCuenta = (dir: string) => 'https://explorer.solana.com/address/' + dir + '?cluster=devnet';

export function Cashback() {
  const wallet = useWallet();
  const { connection } = useConnection();
  const dueno = wallet.publicKey?.toBase58() ?? '';
  const [config, setConfig] = useState<ConfigCashback | null>(null);
  const [negocio, setNegocio] = useState(NEGOCIO_INICIAL);
  const [simbolo, setSimbolo] = useState('CBK');
  const [porcentaje, setPorcentaje] = useState('10');
  const [mintExistente, setMintExistente] = useState('');
  const [reserva, setReserva] = useState<number | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [fase, setFase] = useState('');
  const [firma, setFirma] = useState('');
  const [error, setError] = useState('');
  const [consulta, setConsulta] = useState('');
  const [saldoConsulta, setSaldoConsulta] = useState<number | null>(null);
  const [leyendo, setLeyendo] = useState(false);

  useEffect(() => {
    if (!dueno) { setConfig(null); setReserva(null); return; }
    const guardada = leerConfig(dueno);
    setConfig(guardada);
    if (guardada) { setPorcentaje(String(guardada.porcentaje)); setMintExistente(guardada.mint); }
  }, [dueno]);

  useEffect(() => {
    if (!dueno || !config?.mint) { setReserva(null); return; }
    let activo = true;
    saldoCashback(connection, config.mint, dueno).then((s) => { if (activo) setReserva(s); }).catch(() => { if (activo) setReserva(null); });
    return () => { activo = false; };
  }, [connection, dueno, config]);

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    if (!dueno) return;
    setOcupado(true); setFase('Preparando token Token-2022…'); setFirma(''); setError('');
    try {
      const pct = Number(porcentaje);
      if (!(pct > 0 && pct <= 100)) throw new Error('El porcentaje debe estar entre 0.01% y 100%.');
      const r = await crearTokenCashback(wallet, connection, negocio, simbolo, {
        onEstado: (estado) => setFase(estado === 'firma' ? 'Aprueba la creación del token en tu wallet…' : 'Esperando confirmación en Devnet…'),
      });
      const nueva = { mint: r.mint, porcentaje: pct };
      guardarConfig(dueno, nueva); setConfig(nueva); setMintExistente(r.mint); setFirma(r.firma);
      setFase('Token de cashback creado con reserva inicial.');
    } catch (err) { setFase(''); setError(traducir(err)); }
    finally { setOcupado(false); }
  }

  function guardarExistente(e: React.FormEvent) {
    e.preventDefault();
    if (!dueno) return;
    setError('');
    try {
      const pct = Number(porcentaje);
      if (!(pct > 0 && pct <= 100)) throw new Error('El porcentaje debe estar entre 0.01% y 100%.');
      const limpio = mintExistente.trim();
      if (!limpio) throw new Error('Introduce la dirección del mint.');
      const nueva = { mint: limpio, porcentaje: pct };
      guardarConfig(dueno, nueva); setConfig(nueva);
    } catch (err) { setError(traducir(err)); }
  }

  async function consultar(e: React.FormEvent) {
    e.preventDefault();
    if (!config?.mint) return;
    setLeyendo(true); setError('');
    try { setSaldoConsulta(await saldoCashback(connection, config.mint, consulta || dueno)); }
    catch (err) { setError(traducir(err)); }
    finally { setLeyendo(false); }
  }

  return <>
    <div className="section-heading"><div><p className="eyebrow">TOKEN-2022 · METADATA · PERMANENT DELEGATE</p><h2>Programa de cashback</h2></div><span className="tag">Token Extensions</span></div>
    <div className="workspace-grid">
      <section className="panel">
        <div className="panel-heading"><h3>1. Crear token de recompensas</h3><span className="small-note">Reserva: {formato(RESERVA_INICIAL)} tokens</span></div>
        <form onSubmit={crear}>
          <fieldset disabled={ocupado || !dueno}>
            <label>Nombre del negocio<input value={negocio} onChange={(e) => setNegocio(e.target.value)} required /></label>
            <div className="two-fields">
              <label>Símbolo<input value={simbolo} maxLength={10} onChange={(e) => setSimbolo(e.target.value)} required /></label>
              <label>Porcentaje cashback (%)<input type="number" step="0.01" min="0.01" max="100" value={porcentaje} onChange={(e) => setPorcentaje(e.target.value)} required /></label>
            </div>
            <button className="button primary" type="submit">{ocupado ? 'Creando token…' : 'Crear token Token-2022'}</button>
          </fieldset>
        </form>
        {!dueno && <p className="help">Conecta la wallet del negocio para crear o configurar su token.</p>}
        {ocupado && <p className="notice information" role="status">{fase}</p>}
        {firma && <p className="notice success" role="status"><strong>Token creado.</strong><br/><a href={enlaceTransaccion(firma)} target="_blank" rel="noreferrer">Ver en Explorer</a></p>}
        {error && <p className="notice error" role="alert">{error}</p>}
      </section>

      <section className="panel">
        <div className="panel-heading"><h3>2. Token activo y consulta</h3><span className="small-note">Lectura sin firma</span></div>
        {config ? (
          <div className="registry-summary">
            <div><span className="label">Mint activo</span><a href={enlaceCuenta(config.mint)} target="_blank" rel="noreferrer"><code className="address">{config.mint}</code></a></div>
            <div><span className="label">Porcentaje / Reserva</span><strong>{config.porcentaje}% · {reserva !== null ? formato(reserva) + ' tokens' : '…'}</strong></div>
          </div>
        ) : <p className="help">Aún no hay un mint configurado para esta wallet.</p>}

        <form onSubmit={guardarExistente} style={{ marginTop: '1rem' }}>
          <fieldset disabled={!dueno}>
            <label>Usar mint existente y ajustar porcentaje<input value={mintExistente} onChange={(e) => setMintExistente(e.target.value)} placeholder="Dirección del mint Token-2022" spellCheck={false} /></label>
            <button className="button secondary" type="submit">Guardar configuración</button>
          </fieldset>
        </form>

        {config && (
          <form onSubmit={consultar} style={{ marginTop: '1rem' }}>
            <label>Consultar saldo de cashback (wallet)<input value={consulta} onChange={(e) => setConsulta(e.target.value)} placeholder={dueno || 'Dirección pública'} spellCheck={false} /></label>
            <button className="button secondary" type="submit" disabled={leyendo}>{leyendo ? 'Consultando…' : 'Consultar saldo'}</button>
            {saldoConsulta !== null && <p className="notice success" style={{ marginTop: '0.5rem' }}>Saldo actual: <strong>{formato(saldoConsulta)} tokens</strong></p>}
          </form>
        )}
      </section>
    </div>
    <aside className="notice subtle" style={{ marginTop: '1rem' }}>
      <strong>Sobre PermanentDelegate y transacciones compuestas:</strong>
      <p>Este token designa al negocio como <em>PermanentDelegate</em> en Token-2022, lo que permite recuperar recompensas en caso de devolución sin requerir firma del cliente. Al registrar una venta con wallet de recompensa, la instrucción del registro y la transferencia del token viajan en la misma transacción atómica: si una falla, no se aplica ninguna.</p>
    </aside>
  </>;
}
