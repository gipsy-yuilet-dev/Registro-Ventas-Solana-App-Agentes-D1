/*
CERTIFICADOS POR HITOS DE COMPRAS — logica comun (sin red ni SDK de NFTs)
Se usa igual con Metaplex Core (Dia 3) y con cNFTs de Bubblegum (Dia 4): lo
unico que cambia entre talleres es COMO se emite y se consulta el certificado.
*/
export const HITOS = [1, 3, 5]; // compras necesarias para cada reconocimiento (demostrativo)

export type Emitido = {
  direccion: string;
  owner: string;
  hito: number;
  cliente: number;
  registro: string;
};

export const nombreCertificado = (hito: number) =>
  `Reconocimiento ${hito} ${hito === 1 ? 'compra' : 'compras'}`;

export const hitoAlcanzado = (compras: number): number | null =>
  HITOS.includes(compras) ? compras : null;

export const yaEmitido = (
  registro: string,
  idCliente: number,
  hito: number,
  emitidos: Emitido[],
): boolean =>
  emitidos.some(
    (e) => e.registro === registro && e.cliente === idCliente && e.hito === hito,
  );

export const hitosPendientes = (
  registro: string,
  idCliente: number,
  compras: number,
  emitidos: Emitido[],
): number[] =>
  HITOS.filter((h) => compras >= h && !yaEmitido(registro, idCliente, h, emitidos));

export function uriMetadata(valor: string): string {
  let uri = valor.trim();
  const blob = uri.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/);
  if (blob) uri = `https://raw.githubusercontent.com/${blob[1]}/${blob[2]}/${blob[3]}`;
  if (!/^https:\/\/\S+$/.test(uri)) {
    throw new Error('La metadata debe ser una URL https pública.');
  }
  if (uri.length > 200) {
    throw new Error('La URL de la metadata es demasiado larga (máximo 200 caracteres).');
  }
  return uri;
}
