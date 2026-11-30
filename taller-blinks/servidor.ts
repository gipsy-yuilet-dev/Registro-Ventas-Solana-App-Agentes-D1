import { createServer } from 'node:http';
import { Connection } from '@solana/web3.js';
import { configuracion, metadata, preparar, Problema } from './action';

const c = configuracion(),
  api = '/api/actions/venta-rapida';

const rpc = new Connection(
  process.env.BLINK_RPC_URL || 'https://api.devnet.solana.com',
  'confirmed',
);

// Los errores también llevan estos encabezados: el navegador debe poder leer su mensaje.
const headers = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Action-Version, X-Blockchain-Ids',
  'Access-Control-Expose-Headers': 'X-Action-Version, X-Blockchain-Ids',
  'X-Action-Version': '2.4',
  'X-Blockchain-Ids': 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1',
};

createServer(async (req, res) => {
  const json = (s: number, x: unknown) => {
    res.writeHead(s, headers);
    res.end(JSON.stringify(x));
  };
  try {
    const ruta = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (![api, '/actions.json'].includes(ruta)) return json(404, { message: 'Ruta desconocida.' });

    if (req.method === 'OPTIONS') {
      res.writeHead(204, headers);
      res.end();
      return;
    }

    if (ruta === '/actions.json' && req.method === 'GET')
      return json(200, {
        rules: [
          { pathPattern: '/venta-rapida', apiPath: api },
          { pathPattern: api, apiPath: api },
        ],
      });

    if (ruta === api && req.method === 'GET') return json(200, metadata(c));

    if (ruta === api && req.method === 'POST') {
      let bytes = 0;
      const trozos: Buffer[] = [];
      for await (const trozo of req) {
        bytes += trozo.length;
        if (bytes > 4096) throw new Problema(413, 'Petición demasiado grande.');
        trozos.push(trozo);
      }
      let body;
      try {
        body = JSON.parse(Buffer.concat(trozos).toString('utf8'));
      } catch {
        throw new Problema(400, 'JSON inválido.');
      }
      return json(200, await preparar(c, body?.account, rpc));
    }

    return json(405, { message: 'Método no permitido.' });
  } catch (e) {
    if (e instanceof Problema) return json(e.status, { message: e.message });
    console.error(e instanceof Error ? e.name : 'Error');
    json(503, {
      message:
        'No se pudo preparar la venta. Verifica el IDL propio, la red Devnet, el despliegue y la conexión RPC.',
    });
  }
}).listen(8787, '127.0.0.1', () => console.log('Action lista en 127.0.0.1:8787'));
