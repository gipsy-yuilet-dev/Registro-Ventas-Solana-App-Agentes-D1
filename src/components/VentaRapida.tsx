import { useEffect, useState } from 'react';
import { useWallet, useConnection } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { Transaction } from '@solana/web3.js';
import {
  REGISTRO_PROGRAM_ADDRESS,
  REGISTRAR_VENTA_DISCRIMINATOR,
  getRegistrarVentaInstructionDataDecoder,
} from '../../clients/js/src/generated';
import { comprobarPrograma } from '../solana/seguridad';
import { confirmarEnvio, enlaceTransaccion, traducir } from '../solana/tx';

type Ficha = { title: string; description: string; label: string; icon: string };
const ruta = '/api/actions/venta-rapida';

function rutaDeLaAction() {
  const pedida = new URLSearchParams(window.location.search).get('action');
  const propia = 'solana-action:' + new URL(ruta, window.location.origin).href;
  if (pedida !== null && pedida !== propia)
    throw Error('Esta página solo admite la Action de venta rápida del negocio.');
  return ruta;
}

export function VentaRapida() {
  const wallet = useWallet();
  const { connection } = useConnection();
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [errorCarga, setErrorCarga] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [fase, setFase] = useState('');
  const [firma, setFirma] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [errorTx, setErrorTx] = useState('');

  useEffect(() => {
    let activo = true;
    (async () => {
      try {
        const endpoint = rutaDeLaAction();
        const res = await fetch(endpoint, { headers: { Accept: 'application/json' } });
        const data = await res.json();
        if (!res.ok) throw Error(data.message || 'No se pudo cargar la ficha.');
        if (activo) setFicha(data);
      } catch (e) {
        if (activo) setErrorCarga(traducir(e));
      }
    })();
    return () => { activo = false; };
  }, []);

  async function ejecutar() {
    if (!wallet.publicKey) return;
    setOcupado(true); setErrorTx(''); setFirma(''); setMensaje(''); setFase('Preparando transacción desde la Action…');
    try {
      await comprobarPrograma(connection);
      const endpoint = rutaDeLaAction();
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ account: wallet.publicKey.toBase58() }),
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.message || 'La Action rechazó la solicitud.');

      const tx = Transaction.from(Buffer.from(data.transaction, 'base64'));
      if (tx.instructions.length !== 1) throw Error('La transacción recibida no contiene exactamente una instrucción.');
      const ix = tx.instructions[0];
      if (ix.programId.toBase58() !== REGISTRO_PROGRAM_ADDRESS) throw Error('El programa de la instrucción no coincide.');
      const disc = ix.data.subarray(0, REGISTRAR_VENTA_DISCRIMINATOR.length);
      if (!disc.every((b, i) => b === REGISTRAR_VENTA_DISCRIMINATOR[i])) throw Error('La instrucción no corresponde a registrar_venta.');
      const args = getRegistrarVentaInstructionDataDecoder().decode(ix.data);

      setFase(`Confirma en tu wallet: Cliente #${args.idCliente} · ${args.sku} · ${args.monto} unidades…`);
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
      const sig = await wallet.sendTransaction(tx, connection, { preflightCommitment: 'confirmed' });
      setFase('Esperando confirmación en Devnet…');
      await confirmarEnvio(connection, { signature: sig, blockhash, lastValidBlockHeight });
      setFirma(sig);
      setMensaje(data.message || 'Venta rápida confirmada.');
    } catch (e) {
      setErrorTx(traducir(e));
    } finally {
      setOcupado(false);
      setFase('');
    }
  }

  return <>
    <div className="section-heading"><div><p className="eyebrow">SOLANA ACTIONS · BLINKS</p><h2>Venta rápida</h2></div><a className="button secondary" href="/">Volver al registro</a></div>
    {errorCarga ? <p className="notice error" role="alert">{errorCarga}</p> :
      !ficha ? <section className="panel"><p className="help">Cargando ficha desde {ruta}…</p></section> :
      <section className="panel" style={{ maxWidth: '520px', margin: '0 auto' }}>
        <div style={{ textAlign: 'center', marginBottom: '1rem' }}>
          <img src={ficha.icon} alt={ficha.title} width={96} height={96} style={{ borderRadius: '16px' }} />
        </div>
        <h3>{ficha.title}</h3>
        <p className="help">{ficha.description}</p>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', marginTop: '1.25rem', flexWrap: 'wrap' }}>
          <WalletMultiButton>{wallet.publicKey ? wallet.publicKey.toBase58().slice(0, 4) + '…' + wallet.publicKey.toBase58().slice(-4) : 'Conectar wallet'}</WalletMultiButton>
          <button className="button primary" disabled={!wallet.publicKey || ocupado} onClick={ejecutar}>
            {ocupado ? 'Procesando…' : ficha.label}
          </button>
        </div>
        {ocupado && <p className="notice information" role="status" style={{ marginTop: '1rem' }}>{fase}</p>}
        {firma && <p className="notice success" role="status" style={{ marginTop: '1rem' }}>
          <strong>{mensaje}</strong><br />
          <a href={enlaceTransaccion(firma)} target="_blank" rel="noreferrer">Ver transacción en Explorer</a>
        </p>}
        {errorTx && <p className="notice error" role="alert" style={{ marginTop: '1rem' }}>{errorTx}</p>}
      </section>}
    <aside className="explanation" style={{ marginTop: '1.5rem' }}>
      <strong>Flujo estándar de una Solana Action (GET → POST → Firma):</strong>
      <p>Al abrir esta tarjeta se ejecutó un <code>GET</code> a <code>{ruta}</code> para leer título, icono y descripción. Al pulsar el botón se envía un <code>POST</code> con tu wallet, el servidor verifica las cuentas en Devnet, arma la transacción sin firmar y tu wallet la inspecciona y firma.</p>
    </aside>
  </>;
}
