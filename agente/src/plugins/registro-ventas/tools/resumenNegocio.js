"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getSolBalance = getSolBalance;
const web3_js_1 = require("@solana/web3.js");
async function getSolBalance(agent, input) {
    const connection = new web3_js_1.Connection(agent.connection.rpcEndpoint, "confirmed");
    const pubkey = new web3_js_1.PublicKey(input.wallet_address);
    const lamports = await connection.getBalance(pubkey);
    return {
        wallet_address: input.wallet_address,
        balance_lamports: lamports,
        balance_sol: lamports / 1e9,
    };
}
