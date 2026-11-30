import { PublicKey, SystemProgram, type TransactionInstruction } from '@solana/web3.js';
import {
  TOKEN_2022_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID, ExtensionType, getMintLen, TYPE_SIZE, LENGTH_SIZE,
  getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction,
  createInitializeMetadataPointerInstruction, createInitializePermanentDelegateInstruction,
  createInitializeMintInstruction, createMintToCheckedInstruction, createTransferCheckedInstruction,
} from '@solana/spl-token';
import { createInitializeInstruction, pack, type TokenMetadata } from '@solana/spl-token-metadata';

/*
INSTRUCCIONES DEL CASHBACK — funciones puras
Aqui no hay red ni wallet: solo se arman instrucciones. Quien las envia y quien
firma se decide en lealtad.ts. Separarlas permite probarlas y leerlas aisladas.

Todo usa Token-2022 (TOKEN_2022_PROGRAM_ID). Si se omite, spl-token usa el
programa clasico y las extensiones no existen.
*/

export const DECIMALES = 2; // 1 token = 100 unidades base: permite porcentajes como 2.25
export const RESERVA_INICIAL = 1_000_000; // tokens legibles que se emiten a la reserva del negocio

/** Tokens legibles -> unidades base (enteros). */
export const aBase = (tokens: number) => BigInt(Math.round(tokens * 10 ** DECIMALES));

/** Unidades base -> tokens legibles. */
export const aTokens = (base: bigint) => Number(base) / 10 ** DECIMALES;

/** Cashback en unidades base: porcentaje del monto de la venta, redondeado hacia abajo. */
export function cashbackBase(monto: number, porcentaje: number): bigint {
  if (!(porcentaje > 0 && porcentaje <= 100)) throw new Error('El porcentaje de cashback debe estar entre 0.01% y 100%.');
  return BigInt(Math.floor((monto * porcentaje * 10 ** DECIMALES) / 100));
}

export const ata = (mint: PublicKey, owner: PublicKey) =>
  getAssociatedTokenAddressSync(mint, owner, false, TOKEN_2022_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID);

export function metadataDe(mint: PublicKey, updateAuthority: PublicKey, name: string, symbol: string): TokenMetadata {
  return { mint, name, symbol, uri: '', additionalMetadata: [] };
}

/**
 * Espacio del mint y de la metadata embebida.
 * mintLen solo mide el mint base + extensiones fijas (MetadataPointer y PermanentDelegate).
 * Al inicializar TokenMetadata, Token-2022 reasigna espacio y exige lamports suficientes para totalLen.
 */
export function tamanoMint(metadata: TokenMetadata) {
  const mintLen = getMintLen([ExtensionType.MetadataPointer, ExtensionType.PermanentDelegate]);
  const metadataLen = TYPE_SIZE + LENGTH_SIZE + pack(metadata).length;
  return { mintLen, totalLen: mintLen + metadataLen };
}

/*
Crea un token Token-2022 de cashback, lo apunta a su propia metadata, designa
al negocio como PermanentDelegate y emite la reserva inicial a su ATA.
El orden importa: extensiones -> mint -> metadata -> ATA -> mintTo.
*/
export function ixsCrearToken(negocio: PublicKey, mint: PublicKey, metadata: TokenMetadata, lamports: number): TransactionInstruction[] {
  const { mintLen } = tamanoMint(metadata);
  const reserva = ata(mint, negocio);
  return [
    SystemProgram.createAccount({ fromPubkey: negocio, newAccountPubkey: mint, space: mintLen, lamports, programId: TOKEN_2022_PROGRAM_ID }),
    createInitializeMetadataPointerInstruction(mint, negocio, mint, TOKEN_2022_PROGRAM_ID),
    createInitializePermanentDelegateInstruction(mint, negocio, TOKEN_2022_PROGRAM_ID),
    createInitializeMintInstruction(mint, DECIMALES, negocio, null, TOKEN_2022_PROGRAM_ID),
    createInitializeInstruction({
      programId: TOKEN_2022_PROGRAM_ID, metadata: mint, updateAuthority: negocio, mint, mintAuthority: negocio,
      name: metadata.name, symbol: metadata.symbol, uri: metadata.uri,
    }),
    createAssociatedTokenAccountIdempotentInstruction(negocio, reserva, negocio, mint, TOKEN_2022_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID),
    createMintToCheckedInstruction(mint, reserva, negocio, aBase(RESERVA_INICIAL), DECIMALES, [], TOKEN_2022_PROGRAM_ID),
  ];
}

/*
Cashback de una venta: crea la ATA del cliente si no existe y transfiere desde
la reserva del negocio <- TRANSFER. Firma el negocio, owner de la reserva.
*/
export function ixsCashback(negocio: PublicKey, mint: PublicKey, cliente: PublicKey, cantidad: bigint): TransactionInstruction[] {
  const destino = ata(mint, cliente);
  return [
    createAssociatedTokenAccountIdempotentInstruction(negocio, destino, cliente, mint, TOKEN_2022_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID),
    createTransferCheckedInstruction(ata(mint, negocio), mint, destino, negocio, cantidad, DECIMALES, [], TOKEN_2022_PROGRAM_ID),
  ];
}

/*
Recuperar cashback en una devolucion: mueve tokens de la cuenta del CLIENTE a la
reserva sin la firma del cliente. Solo funciona porque el negocio es el
PermanentDelegate del mint; sin esa extension, Token-2022 rechazaria la firma.
*/
export function ixRecuperar(negocio: PublicKey, mint: PublicKey, cliente: PublicKey, cantidad: bigint): TransactionInstruction {
  return createTransferCheckedInstruction(ata(mint, cliente), mint, ata(mint, negocio), negocio, cantidad, DECIMALES, [], TOKEN_2022_PROGRAM_ID);
}
