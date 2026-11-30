"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const getSolBalance_1 = require("./tools/getSolBalance");
const getTokenAccounts_1 = require("./tools/getTokenAccounts");
const getNFTs_1 = require("./tools/getNFTs");
const getAccountOverview_1 = require("./tools/getAccountOverview");
const getTransaction_1 = require("./tools/getTransaction");
const getTransactionHistory_1 = require("./tools/getTransactionHistory");
const getTokenInfo_1 = require("./tools/getTokenInfo");
const getSolBalance_2 = __importDefault(require("./actions/getSolBalance"));
const getTokenAccounts_2 = __importDefault(require("./actions/getTokenAccounts"));
const getNFTs_2 = __importDefault(require("./actions/getNFTs"));
const getAccountOverview_2 = __importDefault(require("./actions/getAccountOverview"));
const getTransaction_2 = __importDefault(require("./actions/getTransaction"));
const getTransactionHistory_2 = __importDefault(require("./actions/getTransactionHistory"));
const getTokenInfo_2 = __importDefault(require("./actions/getTokenInfo"));
const SolanaReaderPlugin = {
    name: "solana-reader",
    methods: {
        getSolBalance: getSolBalance_1.getSolBalance,
        getTokenAccounts: getTokenAccounts_1.getTokenAccounts,
        getNFTs: getNFTs_1.getNFTs,
        getAccountOverview: getAccountOverview_1.getAccountOverview,
        getTransaction: getTransaction_1.getTransaction,
        getTransactionHistory: getTransactionHistory_1.getTransactionHistory,
        getTokenInfo: getTokenInfo_1.getTokenInfo,
    },
    actions: [
        getSolBalance_2.default,
        getTokenAccounts_2.default,
        getNFTs_2.default,
        getAccountOverview_2.default,
        getTransaction_2.default,
        getTransactionHistory_2.default,
        getTokenInfo_2.default,
    ],
    initialize(agent) {
        Object.entries(this.methods).forEach(([name, fn]) => {
            if (typeof fn === "function") {
                this.methods[name] = fn.bind(null, agent);
            }
        });
    },
};
exports.default = SolanaReaderPlugin;
