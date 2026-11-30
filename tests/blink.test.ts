import test from 'node:test';
import assert from 'node:assert/strict';
import { PublicKey, Transaction } from '@solana/web3.js';
import { instruccion, metadata, prepararVerificada, oferta } from '../taller-blinks/action';
import {
  getRegistrarVentaInstructionDataDecoder,
  REGISTRO_PROGRAM_ADDRESS,
  getClienteEncoder,
  getRegistroEncoder,
} from '../clients/js/src/generated';
import { address } from '@solana/kit';

const c = {
  owner: new PublicKey(new Uint8Array(32).fill(8)),
  negocio: 'Cafeteria',
  id: 1,
  origen: 'https://cafe.example',
};

const estado = (data: Uint8Array) => ({
  data: Buffer.from(data),
  executable: false,
  lamports: 1_000_000,
  owner: new PublicKey(REGISTRO_PROGRAM_ADDRESS),
});

test('la tarjeta describe el mismo café y monto que la instrucción', () => {
  const ficha = metadata(c),
    { ix } = instruccion(c);
  const args = getRegistrarVentaInstructionDataDecoder().decode(ix.data);
  assert.ok(ficha.description.includes(oferta.sku));
  assert.ok(ficha.description.includes(String(oferta.monto)));
  assert.equal(args.sku, oferta.sku);
  assert.equal(args.monto, oferta.monto);
  assert.equal(args.idCliente, c.id);
});

test('prepararVerificada valida cuentas y devuelve transacción sin firmar', async () => {
  const registro = estado(
    getRegistroEncoder().encode({
      owner: address(c.owner.toBase58()),
      nombreNegocio: c.negocio,
      idCounter: 1,
      clientes: [],
    }),
  );
  const cliente = estado(
    getClienteEncoder().encode({
      idCliente: c.id,
      nombre: 'Ana',
      compras: 0,
      historial: [],
    }),
  );

  let cuentas = [registro, cliente, null] as (typeof registro | null)[];
  const rpc = {
    getMultipleAccountsInfo: async () => cuentas,
    getLatestBlockhash: async () => ({
      blockhash: new PublicKey(new Uint8Array(32).fill(4)).toBase58(),
      lastValidBlockHeight: 100,
    }),
  };

  const { transaction } = await prepararVerificada(c, rpc);
  const tx = Transaction.from(Buffer.from(transaction, 'base64'));
  assert.equal(tx.signature, null);
  assert.ok(tx.feePayer?.equals(c.owner));
  assert.equal(tx.instructions.length, 1);

  cuentas = [registro, cliente, estado(new Uint8Array())];
  await assert.rejects(prepararVerificada(c, rpc), /venta activa/);

  cuentas = [registro, null, null];
  await assert.rejects(prepararVerificada(c, rpc), /no existe en/);
});
