import {
  PublicKey,
  Transaction,
  type Connection,
  type Keypair,
  type TransactionInstruction,
} from '@solana/web3.js';
import { address, createNoopSigner } from '@solana/kit';
import {
  getRegistrarVentaInstruction,
  fetchMaybeCliente,
} from '../../clients/js/src/generated';
import { cadena, pdaCliente, pdaRegistro } from './pdas';
import { ENDPOINT, rpc } from './conexion';
import { aWeb3, confirmarEnvio, type WalletFirma, type OpcionesEnvio } from './tx';
import { comprobarDevnet, comprobarPrograma } from './seguridad';
import {
  negocioValido,
  idValido,
  skuValido,
  descripcionValida,
  montoValido,
} from './validaciones';
import {
  HITOS,
  hitoAlcanzado,
  uriMetadata,
  yaEmitido,
  type Emitido,
} from './certificados';
import {
  crearUmi,
  ixsCertificado,
  ixsColeccion,
  leerEmitidos,
} from './certificadoCore';

export type ConfigReconocimientos = { coleccion: string; uri: string };
const umi = crearUmi(ENDPOINT);

const clave = (wallet: string) => 'reconocimientos:' + wallet;

export function leerConfig(wallet: string): ConfigReconocimientos | null {
  try {
    const valor = localStorage.getItem(clave(wallet));
    return valor ? (JSON.parse(valor) as ConfigReconocimientos) : null;
  } catch {
    return null;
  }
}

export function guardarConfig(wallet: string, config: ConfigReconocimientos) {
  try {
    localStorage.setItem(clave(wallet), JSON.stringify(config));
  } catch {
    // localStorage no disponible
  }
}

function publica(valor: string, etiqueta: string): PublicKey {
  const limpio = valor.trim();
  if (!limpio) throw new Error(`${etiqueta} es obligatoria.`);
  try {
    return new PublicKey(limpio);
  } catch {
    throw new Error(`${etiqueta} no es una dirección pública válida.`);
  }
}

async function enviarTx(
  ixs: TransactionInstruction[],
  wallet: WalletFirma,
  connection: Connection,
  opciones?: OpcionesEnvio,
  firmantesExtra: Keypair[] = [],
): Promise<string> {
  if (!wallet.publicKey || !wallet.sendTransaction) {
    throw new Error('Conecta una wallet compatible para firmar.');
  }
  await comprobarDevnet(connection);
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({
    feePayer: wallet.publicKey,
    blockhash,
    lastValidBlockHeight,
  }).add(...ixs);
  if (firmantesExtra.length > 0) tx.partialSign(...firmantesExtra);

  opciones?.onEstado?.('firma');
  const firma = await wallet.sendTransaction(tx, connection);
  opciones?.onEstado?.('confirmacion');
  await confirmarEnvio(connection, firma, blockhash, lastValidBlockHeight);
  return firma;
}

export async function leerCertificados(coleccion: string): Promise<Emitido[]> {
  return leerEmitidos(umi, publica(coleccion, 'La dirección de la colección').toBase58());
}

export async function crearColeccion(
  wallet: WalletFirma,
  connection: Connection,
  nombreNegocio: string,
  uri: string,
  opciones?: OpcionesEnvio,
): Promise<{ firma: string; coleccion: string }> {
  if (!wallet.publicKey) throw new Error('Conecta tu wallet primero.');
  nombreNegocio = negocioValido(nombreNegocio);
  const uriValida = uriMetadata(uri);
  const col = ixsColeccion(
    umi,
    wallet.publicKey,
    `Reconocimientos · ${nombreNegocio}`,
    uriValida,
  );
  const firma = await enviarTx(col.ixs, wallet, connection, opciones, [col.firmante]);
  return { firma, coleccion: col.direccion };
}

export async function emitirCertificado(
  wallet: WalletFirma,
  connection: Connection,
  config: ConfigReconocimientos,
  nombreNegocio: string,
  idCliente: number,
  hito: number,
  destino: string,
  opciones?: OpcionesEnvio,
) {
  if (!wallet.publicKey) throw new Error('Conecta tu wallet primero.');
  nombreNegocio = negocioValido(nombreNegocio);
  idCliente = idValido(idCliente);
  const cliente = publica(destino, 'La wallet del cliente');
  await comprobarPrograma(connection);

  const registro = pdaRegistro(nombreNegocio, address(wallet.publicKey.toBase58()));
  const cuenta = await fetchMaybeCliente(rpc, pdaCliente(registro, idCliente));
  if (!cuenta.exists) throw new Error('El cliente no existe en este registro.');
  if (cuenta.data.compras < hito) {
    throw new Error(
      `El cliente tiene ${cuenta.data.compras} compras; el reconocimiento requiere ${hito}.`,
    );
  }
  if (yaEmitido(registro, idCliente, hito, await leerCertificados(config.coleccion))) {
    throw new Error('Este cliente ya tiene ese reconocimiento.');
  }

  const cert = ixsCertificado(
    umi,
    wallet.publicKey,
    config.coleccion,
    cliente,
    {
      hito,
      idCliente,
      nombreCliente: cuenta.data.nombre,
      registro,
      negocio: nombreNegocio,
    },
    config.uri,
  );
  const antes = await connection.getBalance(wallet.publicKey, 'confirmed');
  const firma = await enviarTx(cert.ixs, wallet, connection, opciones, [cert.firmante]);
  const despues = await connection
    .getBalance(wallet.publicKey, 'confirmed')
    .catch(() => null);
  return {
    firma,
    certificado: cert.direccion,
    costoSol: despues === null ? null : (antes - despues) / 1e9,
  };
}

export async function registrarVentaConReconocimiento(
  wallet: WalletFirma,
  connection: Connection,
  config: ConfigReconocimientos,
  nombreNegocio: string,
  idCliente: number,
  sku: string,
  descripcion: string,
  monto: number,
  destino: string,
  opciones?: OpcionesEnvio,
) {
  if (!wallet.publicKey) throw new Error('Conecta tu wallet primero.');
  nombreNegocio = negocioValido(nombreNegocio);
  idCliente = idValido(idCliente);
  sku = skuValido(sku);
  descripcion = descripcionValida(descripcion);
  monto = montoValido(monto);
  const cliente = publica(destino, 'La wallet del cliente');
  await comprobarPrograma(connection);

  const owner = address(wallet.publicKey.toBase58());
  const c = cadena(nombreNegocio, owner, idCliente, sku);
  const cuenta = await fetchMaybeCliente(rpc, c.cliente);
  if (!cuenta.exists) throw new Error('El cliente no existe en este registro.');

  const ixVenta = aWeb3(
    getRegistrarVentaInstruction({
      registro: c.registro,
      cliente: c.cliente,
      venta: c.venta,
      owner: createNoopSigner(owner),
      nombreNegocio,
      idCliente,
      sku,
      descripcion,
      monto,
    }),
  );

  const ixs: TransactionInstruction[] = [ixVenta];
  const firmantes: Keypair[] = [];
  const compras = cuenta.data.compras + 1;
  const hito = hitoAlcanzado(compras);
  let certificado: { hito: number; direccion: string } | null = null;

  if (
    hito &&
    !yaEmitido(c.registro, idCliente, hito, await leerCertificados(config.coleccion))
  ) {
    const cert = ixsCertificado(
      umi,
      wallet.publicKey,
      config.coleccion,
      cliente,
      {
        hito,
        idCliente,
        nombreCliente: cuenta.data.nombre,
        registro: c.registro,
        negocio: nombreNegocio,
      },
      config.uri,
    );
    ixs.push(...cert.ixs);
    firmantes.push(cert.firmante);
    certificado = { hito, direccion: cert.direccion };
  }

  const firma = await enviarTx(ixs, wallet, connection, opciones, firmantes);
  const proximo = HITOS.find((h) => h > compras) ?? null;
  return { firma, certificado, compras, proximo };
}
