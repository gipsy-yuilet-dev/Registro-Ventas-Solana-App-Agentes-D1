import { Keypair, PublicKey, type TransactionInstruction } from '@solana/web3.js';
import { createUmi } from '@metaplex-foundation/umi-bundle-defaults';
import { createNoopSigner, generateSigner, publicKey, some, type KeypairSigner, type TransactionBuilder, type Umi } from '@metaplex-foundation/umi';
import { mplCore, createCollection } from '@metaplex-foundation/mpl-core';
import { mplBubblegum, createTreeV2, mintV2, fetchTreeConfigFromSeeds, parseLeafFromMintV2Transaction } from '@metaplex-foundation/mpl-bubblegum';
import { dasApi, type DasApiInterface } from '@metaplex-foundation/digital-asset-standard-api';
import { toWeb3JsInstruction } from '@metaplex-foundation/umi-web3js-adapters';
import { base58 } from '@metaplex-foundation/umi/serializers';
import { nombreCertificado, type Emitido } from './certificados';

export const crearUmi = (endpoint: string) => createUmi(endpoint).use(mplCore()).use(mplBubblegum()).use(dasApi());

const das = (umi: Umi) => umi.rpc as unknown as DasApiInterface;
const negocioUmi = (negocio: PublicKey) => createNoopSigner(publicKey(negocio.toBase58()));
const aWeb3 = (builder: TransactionBuilder) => builder.getInstructions().map(toWeb3JsInstruction);
const firmante = (cuentaNueva: KeypairSigner) => Keypair.fromSecretKey(cuentaNueva.secretKey);

export const nombreCnft = (hito: number, idCliente: number) => `${nombreCertificado(hito)} #${idCliente}`;

function leerNombre(nombre: string) {
  const m = nombre.match(/^Reconocimiento (\d+) compras? #(\d+)$/);
  return m ? { hito: Number(m[1]), cliente: Number(m[2]) } : null;
}

export function ixsColeccion(umi: Umi, negocio: PublicKey, nombre: string, uri: string) {
  const coleccion = generateSigner(umi);
  const autoridad = negocioUmi(negocio);
  const ixs = aWeb3(createCollection(umi, {
    collection: coleccion,
    name: nombre,
    uri,
    payer: autoridad,
    updateAuthority: autoridad.publicKey,
    plugins: [{ type: 'BubblegumV2' }],
  }));
  return { ixs, firmante: firmante(coleccion), direccion: coleccion.publicKey.toString() };
}

export async function ixsArbol(umi: Umi, negocio: PublicKey, profundidad = 14, buffer = 64) {
  const arbol = generateSigner(umi);
  const autoridad = negocioUmi(negocio);
  const builder = await createTreeV2(umi, {
    merkleTree: arbol,
    maxDepth: profundidad,
    maxBufferSize: buffer,
    public: true,
    payer: autoridad,
    treeCreator: autoridad,
  });
  return { ixs: aWeb3(builder), firmante: firmante(arbol), direccion: arbol.publicKey.toString() };
}

export async function infoArbol(umi: Umi, arbol: string) {
  const c = await fetchTreeConfigFromSeeds(umi, { merkleTree: publicKey(arbol) });
  return {
    capacidad: Number(c.totalMintCapacity),
    emitidos: Number(c.numMinted),
    publico: c.isPublic,
    creador: c.treeCreator.toString(),
  };
}

export function ixsCertificado(
  umi: Umi,
  negocio: PublicKey,
  arbol: string,
  coleccion: string,
  cliente: PublicKey,
  hito: number,
  idCliente: number,
  uri: string,
): TransactionInstruction[] {
  const autoridad = negocioUmi(negocio);
  return aWeb3(mintV2(umi, {
    payer: autoridad,
    treeCreatorOrDelegate: autoridad,
    collectionAuthority: autoridad,
    leafOwner: publicKey(cliente.toBase58()),
    merkleTree: publicKey(arbol),
    coreCollection: publicKey(coleccion),
    metadata: {
      name: nombreCnft(hito, idCliente),
      uri,
      sellerFeeBasisPoints: 0,
      collection: some(publicKey(coleccion)),
      creators: [],
    },
  }));
}

export async function idDesdeTransaccion(umi: Umi, firma: string, intentos = 6): Promise<string | null> {
  for (let i = 0; i < intentos; i++) {
    try {
      return (await parseLeafFromMintV2Transaction(umi, base58.serialize(firma))).id.toString();
    } catch {
      if (i + 1 < intentos) await new Promise((r) => setTimeout(r, 2000));
    }
  }
  return null;
}

export async function leerEmitidos(umi: Umi, coleccion: string, registro: string): Promise<Emitido[]> {
  let resultado;
  try {
    resultado = await das(umi).getAssetsByGroup({ groupKey: 'collection', groupValue: coleccion, limit: 1000 });
  } catch {
    throw new Error('No se pudo consultar la DAS API. Revisa VITE_SOLANA_RPC_URL, la red Devnet y los límites de tu proveedor.');
  }
  return resultado.items.flatMap((a) => {
    const datos = leerNombre(a.content.metadata.name);
    return datos ? [{ direccion: a.id.toString(), owner: a.ownership.owner.toString(), hito: datos.hito, cliente: datos.cliente, registro }] : [];
  });
}
