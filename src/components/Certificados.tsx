import { useCallback, useEffect, useState } from 'react';
import { address } from '@solana/kit';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { NEGOCIO_INICIAL } from '../config/interfaz';
import { traducir, enlaceTransaccion } from '../solana/tx';
import { leerRegistro, type RegistroUI } from '../solana/lecturas';
import {
  HITOS,
  hitosPendientes,
  nombreCertificado,
  uriMetadata,
  type Emitido,
} from '../solana/certificados';
import {
  crearColeccion,
  emitirCertificado,
  guardarConfig,
  leerCertificados,
  leerConfig,
  type ConfigReconocimientos,
} from '../solana/reconocimientos';

const enlaceCuenta = (dir: string) =>
  'https://explorer.solana.com/address/' + dir + '?cluster=devnet';
const corta = (dir: string) => dir.slice(0, 4) + '…' + dir.slice(-4);

export function Certificados() {
  const wallet = useWallet();
  const { connection } = useConnection();
  const dueno = wallet.publicKey?.toBase58() ?? '';
  const [config, setConfig] = useState<ConfigReconocimientos | null>(null);
  const [negocio, setNegocio] = useState(NEGOCIO_INICIAL);
  const [uri, setUri] = useState(
    'https://raw.githubusercontent.com/WayLearnLatam/Solana-NFTs-Template/main/metadata.json',
  );
  const [coleccionExistente, setColeccionExistente] = useState('');
  const [registro, setRegistro] = useState<RegistroUI | null>(null);
  const [emitidos, setEmitidos] = useState<Emitido[]>([]);
  const [wallets, setWallets] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);
  const [fase, setFase] = useState('');
  const [resultado, setResultado] = useState<{ texto: string; firma: string } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const c = dueno ? leerConfig(dueno) : null;
    setConfig(c);
    if (c?.uri) setUri(c.uri);
    setResultado(null);
    setError('');
  }, [dueno]);

  const cargar = useCallback(async () => {
    if (!dueno || !config) return;
    try {
      const [r, e] = await Promise.all([
        leerRegistro(negocio.trim(), address(dueno)),
        leerCertificados(config.coleccion),
      ]);
      setRegistro(r);
      setEmitidos(e);
    } catch (e) {
      setError(traducir(e));
    }
  }, [dueno, config, negocio]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  function actualizar(nueva: ConfigReconocimientos) {
    if (!dueno) return;
    guardarConfig(dueno, nueva);
    setConfig(nueva);
  }

  async function manejarCrearColeccion(e: React.FormEvent) {
    e.preventDefault();
    if (!dueno) return;
    setOcupado(true);
    setFase('Preparando colección en Metaplex Core…');
    setError('');
    setResultado(null);
    try {
      const r = await crearColeccion(wallet, connection, negocio, uri, {
        onEstado: (s) =>
          setFase(
            s === 'firma'
              ? 'Aprueba la creación en tu wallet…'
              : 'Esperando confirmación de Devnet…',
          ),
      });
      const nueva = { coleccion: r.coleccion, uri: uriMetadata(uri) };
      actualizar(nueva);
      setResultado({
        texto: `Colección creada: ${r.coleccion}`,
        firma: r.firma,
      });
    } catch (err) {
      setError(traducir(err));
    } finally {
      setOcupado(false);
      setFase('');
    }
  }

  function manejarRecuperar(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const col = coleccionExistente.trim();
      if (!col) throw new Error('Ingresa la dirección de una colección existente.');
      const uriValida = uriMetadata(uri);
      actualizar({ coleccion: col, uri: uriValida });
      setColeccionExistente('');
    } catch (err) {
      setError(traducir(err));
    }
  }

  async function manejarEmitir(idCliente: number, hito: number) {
    if (!dueno || !config) return;
    const claveItem = `${idCliente}-${hito}`;
    const destino = wallets[claveItem] ?? '';
    setOcupado(true);
    setFase('Armando Asset de Metaplex Core…');
    setError('');
    setResultado(null);
    try {
      const r = await emitirCertificado(
        wallet,
        connection,
        config,
        negocio,
        idCliente,
        hito,
        destino,
        {
          onEstado: (s) =>
            setFase(
              s === 'firma'
                ? 'Aprueba la emisión en tu wallet…'
                : 'Confirmando Asset en Devnet…',
            ),
        },
      );
      const costoTexto =
        r.costoSol !== null ? ` · Desembolso pagador: ${r.costoSol.toFixed(6)} SOL` : '';
      setResultado({
        texto: `${nombreCertificado(hito)} emitido (${r.certificado})${costoTexto}`,
        firma: r.firma,
      });
      await cargar();
    } catch (err) {
      setError(traducir(err));
    } finally {
      setOcupado(false);
      setFase('');
    }
  }

  return (
    <>
      <div className="section-heading">
        <div>
          <p className="eyebrow">METAPLEX CORE · ASSETS NO FUNGIBLES</p>
          <h2>Reconocimientos por compras</h2>
        </div>
        <span className="tag">Hitos: {HITOS.join(', ')} compras</span>
      </div>

      <section className="panel">
        <div className="panel-heading">
          <h3>1. Colección del negocio</h3>
          <span className="small-note">
            {config ? 'Configurada' : 'Requiere creación o recuperación'}
          </span>
        </div>

        <div className="lookup-fields">
          <label>
            Nombre del negocio
            <input
              value={negocio}
              disabled={ocupado}
              onChange={(e) => setNegocio(e.target.value)}
            />
          </label>
          <label>
            URI pública de metadata (JSON)
            <input
              value={uri}
              disabled={ocupado}
              onChange={(e) => setUri(e.target.value)}
              spellCheck={false}
            />
          </label>
        </div>

        {config ? (
          <>
            <p className="help">
              Colección activa:{' '}
              <a href={enlaceCuenta(config.coleccion)} target="_blank" rel="noreferrer">
                <code>{config.coleccion}</code>
              </a>
            </p>
            <div className="lookup-fields">
              <button
                className="button secondary"
                disabled={ocupado}
                onClick={() => {
                  try {
                    actualizar({ ...config, uri: uriMetadata(uri) });
                    setResultado({ texto: 'URI actualizada para próximas emisiones.', firma: '' });
                  } catch (e) {
                    setError(traducir(e));
                  }
                }}
              >
                Actualizar URI
              </button>
              <button
                className="button secondary"
                disabled={ocupado}
                onClick={() => void cargar()}
              >
                Refrescar datos
              </button>
            </div>
          </>
        ) : (
          <div className="workspace-grid">
            <form onSubmit={manejarCrearColeccion}>
              <p className="help">Crea una nueva colección en Metaplex Core en Devnet.</p>
              <button
                className="button primary"
                type="submit"
                disabled={ocupado || !dueno || !negocio.trim()}
              >
                Crear colección Core
              </button>
            </form>
            <form onSubmit={manejarRecuperar}>
              <label>
                O recupera una colección existente
                <input
                  value={coleccionExistente}
                  disabled={ocupado}
                  onChange={(e) => setColeccionExistente(e.target.value)}
                  placeholder="Dirección de la colección"
                  spellCheck={false}
                />
              </label>
              <button className="button secondary" type="submit" disabled={ocupado || !dueno}>
                Guardar configuración
              </button>
            </form>
          </div>
        )}

        {ocupado && (
          <p className="notice information" role="status">
            {fase}
          </p>
        )}
        {resultado && (
          <p className="notice success" role="status">
            <strong>{resultado.texto}</strong>
            {resultado.firma && (
              <>
                <br />
                <a href={enlaceTransaccion(resultado.firma)} target="_blank" rel="noreferrer">
                  Ver transacción en Explorer
                </a>
              </>
            )}
          </p>
        )}
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
      </section>

      {config && (
        <div className="workspace-grid">
          <section className="panel">
            <div className="panel-heading">
              <h3>2. Reconocimientos pendientes</h3>
              <span className="small-note">Hitos alcanzados sin emitir</span>
            </div>
            {!registro ? (
              <p className="empty-line">Conecta la wallet del negocio y verifica el nombre.</p>
            ) : (
              registro.clientes.map((c) => {
                const pendientes = hitosPendientes(
                  registro.direccion,
                  c.idCliente,
                  c.compras,
                  emitidos,
                );
                return (
                  <article className="customer" key={c.direccion}>
                    <header>
                      <div>
                        <strong>{c.nombre}</strong>
                        <span className="small-note">
                          Cliente #{c.idCliente} · {c.compras} compras activas
                        </span>
                      </div>
                    </header>
                    {pendientes.length === 0 ? (
                      <p className="empty-line">Sin reconocimientos pendientes.</p>
                    ) : (
                      pendientes.map((h) => {
                        const k = `${c.idCliente}-${h}`;
                        return (
                          <div key={k} className="lookup-fields">
                            <label>
                              {nombreCertificado(h)} · Wallet destino
                              <input
                                value={wallets[k] ?? ''}
                                disabled={ocupado}
                                onChange={(e) =>
                                  setWallets((prev) => ({ ...prev, [k]: e.target.value }))
                                }
                                placeholder="Wallet del cliente en Devnet"
                                spellCheck={false}
                              />
                            </label>
                            <button
                              className="button primary"
                              disabled={ocupado || !(wallets[k] ?? '').trim()}
                              onClick={() => void manejarEmitir(c.idCliente, h)}
                            >
                              Emitir NFT
                            </button>
                          </div>
                        );
                      })
                    )}
                  </article>
                );
              })
            )}
          </section>

          <section className="panel">
            <div className="panel-heading">
              <h3>3. Assets emitidos</h3>
              <span className="count">{emitidos.length} NFTs</span>
            </div>
            {emitidos.length === 0 ? (
              <p className="empty-line">Aún no se han emitido reconocimientos en esta colección.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Hito</th>
                      <th>Cliente</th>
                      <th>Propietario</th>
                      <th>Asset Core</th>
                    </tr>
                  </thead>
                  <tbody>
                    {emitidos.map((e) => (
                      <tr key={e.direccion}>
                        <td>{nombreCertificado(e.hito)}</td>
                        <td>#{e.cliente}</td>
                        <td>
                          <code>{corta(e.owner)}</code>
                        </td>
                        <td>
                          <a href={enlaceCuenta(e.direccion)} target="_blank" rel="noreferrer">
                            <code>{corta(e.direccion)}</code>
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      <aside className="notice subtle">
        <strong>Cada certificado es una cuenta.</strong>
        <p>
          Con Metaplex Core cada reconocimiento es un Asset: una cuenta propia con dueño,
          metadata y atributos on-chain (hito, cliente y registro). El negocio cubre la creación.
          El Asset nace congelado y el negocio conserva la autoridad para descongelarlo.
        </p>
      </aside>
    </>
  );
}
