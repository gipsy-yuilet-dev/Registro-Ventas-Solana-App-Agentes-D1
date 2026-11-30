import { Keypair, PublicKey, type TransactionInstruction } from '@solana/web3.js';
import { createUmi } from '@metaplex-foundation/umi-bundle-defaults';
import {
  createNoopSigner,
  generateSigner,
  publicKey,
  type TransactionBuilder,
  type Umi,
  type KeypairSigner,
} from '@metaplex-foundation/umi';
import {
  mplCore,
  create,
  createCollection,
  fetchAssetsByCollection,
} from '@metaplex-foundation/mpl-core';
import { toWeb3JsInstruction } from '@metaplex-foundation/umi-web3js-adapters';
import { nombreCertificado, type Emitido } from './certificados';

/*
CERTIFICADOS CON METAPLEX CORE — funciones puras (sin wallet)
Metaplex Core usa Umi, otro SDK. Aqui Umi solo ARMA instrucciones; se convierten
a web3.js con toWeb3JsInstruction y las envia la wallet de la app, igual que las
instrucciones del programa del registro. Asi caben en la misma transaccion.
*/
export const crearUmi = (endpoint: string) => createUmi(endpoint).use(mplCore());

export type Construido = {
  ixs: TransactionInstruction[];
  firmante: Keypair;
  direccion: string;
};

function aWeb3(builder: TransactionBuilder, cuentaNueva: KeypairSigner): Construido {
  return {
    ixs: builder.getInstructions().map(toWeb3JsInstruction),
    firmante: Keypair.fromSecretKey(cuentaNueva.secretKey),
    direccion: cuentaNueva.publicKey.toString(),
  };
}

/** Coleccion de reconocimientos. El negocio paga y es su update authority. */
export function ixsColeccion(
  umi: Umi,
  negocio: PublicKey,
  nombre: string,
  uri: string,
): Construido {
  const autoridad = createNoopSigner(publicKey(negocio.toBase58()));
  const coleccion = generateSigner(umi);
  return aWeb3(
    createCollection(umi, {
      collection: coleccion,
      name: nombre,
      uri,
      payer: autoridad,
      updateAuthority: autoridad.publicKey,
    }),
    coleccion,
  );
}

export type DatosCertificado = {
  hito: number;
  idCliente: number;
  nombreCliente: string;
  registro: string;
  negocio: string;
};

/**
 * Certificado = Asset de Core dentro de la coleccion:
 * - owner: la wallet del cliente (es suyo)
 * - authority/payer: el negocio
 * - Attributes: datos on-chain que enlazan el NFT con las cuentas del programa
 * - PermanentFreezeDelegate: inicia congelado; la update authority puede descongelarlo
 */
export function ixsCertificado(
  umi: Umi,
  negocio: PublicKey,
  coleccion: string,
  cliente: PublicKey,
  datos: DatosCertificado,
  uri: string,
): Construido {
  const autoridad = createNoopSigner(publicKey(negocio.toBase58()));
  const asset = generateSigner(umi);
  return aWeb3(
    create(umi, {
      asset,
      collection: { publicKey: publicKey(coleccion) },
      name: nombreCertificado(datos.hito),
      uri,
      owner: publicKey(cliente.toBase58()),
      payer: autoridad,
      authority: autoridad,
      plugins: [
        {
          type: 'Attributes',
          attributeList: [
            { key: 'hito', value: String(datos.hito) },
            { key: 'cliente', value: String(datos.idCliente) },
            { key: 'nombre', value: datos.nombreCliente },
            { key: 'registro', value: datos.registro },
            { key: 'negocio', value: datos.negocio },
          ],
        },
        {
          type: 'PermanentFreezeDelegate',
          frozen: true,
          authority: { type: 'UpdateAuthority' },
        },
      ],
    }),
    asset,
  );
}

/** Consulta los Assets emitidos dentro de la coleccion (funciona con RPC normal). */
export async function leerEmitidos(umi: Umi, coleccion: string): Promise<Emitido[]> {
  const assets = await fetchAssetsByCollection(umi, publicKey(coleccion));
  return assets.map((asset) => {
    const attr = Object.fromEntries(
      (asset.attributes?.attributeList ?? []).map((a) => [a.key, a.value]),
    );
    return {
      direccion: asset.publicKey.toString(),
      owner: asset.owner.toString(),
      hito: Number(attr.hito),
      cliente: Number(attr.cliente),
      registro: attr.registro ?? '',
    };
  });
}
