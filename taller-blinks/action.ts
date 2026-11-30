import { address, createNoopSigner, type ReadonlyUint8Array } from '@solana/kit';
import { Connection, PublicKey, Transaction } from '@solana/web3.js';
import {
  getRegistrarVentaInstruction,
  getRegistroDecoder,
  getClienteDecoder,
  REGISTRO_PROGRAM_ADDRESS,
  REGISTRO_DISCRIMINATOR,
  CLIENTE_DISCRIMINATOR,
} from '../clients/js/src/generated';
import { cadena } from '../src/solana/pdas';
import { aWeb3 } from '../src/solana/tx';
import { comprobarPrograma } from '../src/solana/seguridad';
import { negocioValido, idValido } from '../src/solana/validaciones';

export const oferta = { sku: 'CAF01', descripcion: 'Café de la casa', monto: 50 };

export class Problema extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function clave(s: unknown) {
  if (typeof s !== 'string') throw new Problema(400, 'Se requiere account en base58.');
  try {
    const p = new PublicKey(s);
    if (p.toBase58() !== s) throw Error();
    return p;
  } catch {
    throw new Problema(400, 'Dirección pública inválida.');
  }
}

export function configuracion() {
  if (!process.env.BLINK_OWNER?.trim())
    throw Error('Completa BLINK_OWNER con la dirección pública del negocio.');
  const owner = clave(process.env.BLINK_OWNER.trim());
  const negocio = negocioValido(process.env.BLINK_NEGOCIO ?? '');
  const id = idValido(Number(process.env.BLINK_CLIENTE));
  const origen = new URL(process.env.BLINK_ORIGEN ?? 'http://localhost:5173').origin;
  return { owner, negocio, id, origen };
}

export type Config = ReturnType<typeof configuracion>;

export function metadata(c: Config) {
  return {
    type: 'action',
    title: 'Venta rápida · ' + c.negocio,
    icon: c.origen + '/cafe.svg',
    label: 'Registrar café',
    description: `Devnet · Cliente #${c.id} · ${oferta.descripcion} (${oferta.sku}) · Importe ${oferta.monto} unidades. Registra una venta; no cobra SOL. Firma la wallet del negocio.`,
  };
}

// El noop signer describe el rol del owner. No tiene claves y no firma.
export function instruccion(c: Config) {
  const owner = createNoopSigner(address(c.owner.toBase58()));
  const p = cadena(c.negocio, owner.address, c.id, oferta.sku);
  return {
    p,
    ix: aWeb3(getRegistrarVentaInstruction({ owner, ...p, idCliente: c.id, ...oferta })),
  };
}

type RpcVerificacion = Pick<Connection, 'getMultipleAccountsInfo' | 'getLatestBlockhash'>;

function tieneDiscriminador(data: Uint8Array, disc: ReadonlyUint8Array) {
  return data.length >= disc.length && disc.every((b, i) => data[i] === b);
}

export async function prepararVerificada(c: Config, rpc: RpcVerificacion) {
  const { p, ix } = instruccion(c);
  const [infoRegistro, infoCliente, infoVenta] = await rpc.getMultipleAccountsInfo([
    new PublicKey(p.registro),
    new PublicKey(p.cliente),
    new PublicKey(p.venta),
  ]);

  if (!infoRegistro || infoRegistro.owner.toBase58() !== REGISTRO_PROGRAM_ADDRESS || !tieneDiscriminador(infoRegistro.data, REGISTRO_DISCRIMINATOR)) {
    throw new Problema(404, `Crea el negocio "${c.negocio}" antes de usar la venta rápida.`);
  }
  getRegistroDecoder().decode(infoRegistro.data);

  if (!infoCliente || infoCliente.owner.toBase58() !== REGISTRO_PROGRAM_ADDRESS || !tieneDiscriminador(infoCliente.data, CLIENTE_DISCRIMINATOR)) {
    throw new Problema(404, `El cliente #${c.id} no existe en "${c.negocio}".`);
  }
  const cliente = getClienteDecoder().decode(infoCliente.data);
  if (cliente.historial.length >= 255) {
    throw new Problema(409, 'El cliente alcanzó el límite de ventas activas.');
  }

  if (infoVenta) {
    throw new Problema(409, `El cliente #${c.id} ya tiene una venta activa con SKU ${oferta.sku}.`);
  }

  const { blockhash, lastValidBlockHeight } = await rpc.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: c.owner, blockhash, lastValidBlockHeight }).add(ix);

  return {
    type: 'transaction' as const,
    transaction: tx
      .serialize({ requireAllSignatures: false, verifySignatures: false })
      .toString('base64'),
    message: 'Registrar café en Devnet: el importe es un dato, no un pago.',
  };
}

export async function preparar(c: Config, cuenta: unknown, rpc: Connection) {
  const firmante = clave(cuenta);
  if (!firmante.equals(c.owner))
    throw new Problema(403, 'Esta venta la firma la wallet del negocio.');
  await comprobarPrograma(rpc);
  return prepararVerificada(c, rpc);
}
