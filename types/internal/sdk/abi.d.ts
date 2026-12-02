export declare const PROOF_TUPLE = "(uint256[2] a, uint256[2][2] b, uint256[2] c, bytes32 root, bytes32[] inputNullifiers, bytes32[2] outputCommitments, uint256 publicAmount, bytes32 extDataHash)";
export declare const EXT_TUPLE = "(address recipient, int256 extAmount, address relayer, uint256 fee, bytes encryptedOutput1, bytes encryptedOutput2, bytes adapterData)";
export declare const poolAbi: readonly [{
    readonly name: "NewCommitment";
    readonly type: "event";
    readonly inputs: readonly [{
        readonly type: "bytes32";
        readonly name: "commitment";
    }, {
        readonly type: "uint256";
        readonly name: "index";
    }, {
        readonly type: "bytes";
        readonly name: "encryptedOutput";
    }];
}, {
    readonly name: "NewNullifier";
    readonly type: "event";
    readonly inputs: readonly [{
        readonly type: "bytes32";
        readonly name: "nullifier";
    }];
}, {
    readonly name: "Shielded";
    readonly type: "event";
    readonly inputs: readonly [{
        readonly type: "address";
        readonly name: "from";
        readonly indexed: true;
    }, {
        readonly type: "uint256";
        readonly name: "amount";
    }, {
        readonly type: "uint256";
        readonly name: "protocolFee";
    }];
}, {
    readonly name: "token";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [];
    readonly outputs: readonly [{
        readonly type: "address";
    }];
}, {
    readonly name: "nextIndex";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [];
    readonly outputs: readonly [{
        readonly type: "uint32";
    }];
}, {
    readonly name: "getLastRoot";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [];
    readonly outputs: readonly [{
        readonly type: "bytes32";
    }];
}, {
    readonly name: "isKnownRoot";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "bytes32";
    }];
    readonly outputs: readonly [{
        readonly type: "bool";
    }];
}, {
    readonly name: "isSpent";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "bytes32";
    }];
    readonly outputs: readonly [{
        readonly type: "bool";
    }];
}, {
    readonly name: "transact";
    readonly type: "function";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly type: "tuple";
        readonly components: readonly [{
            readonly type: "uint256[2]";
            readonly name: "a";
        }, {
            readonly type: "uint256[2][2]";
            readonly name: "b";
        }, {
            readonly type: "uint256[2]";
            readonly name: "c";
        }, {
            readonly type: "bytes32";
            readonly name: "root";
        }, {
            readonly type: "bytes32[]";
            readonly name: "inputNullifiers";
        }, {
            readonly type: "bytes32[2]";
            readonly name: "outputCommitments";
        }, {
            readonly type: "uint256";
            readonly name: "publicAmount";
        }, {
            readonly type: "bytes32";
            readonly name: "extDataHash";
        }];
        readonly name: "proof";
    }, {
        readonly type: "tuple";
        readonly components: readonly [{
            readonly type: "address";
            readonly name: "recipient";
        }, {
            readonly type: "int256";
            readonly name: "extAmount";
        }, {
            readonly type: "address";
            readonly name: "relayer";
        }, {
            readonly type: "uint256";
            readonly name: "fee";
        }, {
            readonly type: "bytes";
            readonly name: "encryptedOutput1";
        }, {
            readonly type: "bytes";
            readonly name: "encryptedOutput2";
        }, {
            readonly type: "bytes";
            readonly name: "adapterData";
        }];
        readonly name: "extData";
    }];
    readonly outputs: readonly [];
}, {
    readonly name: "shield";
    readonly type: "function";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly type: "uint256";
        readonly name: "amount";
    }, {
        readonly type: "uint256";
        readonly name: "notePubkey";
    }, {
        readonly type: "uint256";
        readonly name: "blinding";
    }, {
        readonly type: "bytes";
        readonly name: "encryptedOutput";
    }];
    readonly outputs: readonly [];
}];
/** SottoVault.Proof: UltraHonk proof bytes + the public values the vault checks itself */
export declare const VAULT_PROOF_TUPLE = "(bytes proof, bytes32 root, bytes32[3] inputNullifiers, bytes32[3] outputCommitments, uint256 publicAmount, bytes32 extDataHash)";
export declare const VAULT_EXT_TUPLE = "(address recipient, int256 extAmount, address token, address relayer, uint256 fee, address gasToken, uint256 gasFee, bytes encryptedOutput1, bytes encryptedOutput2, bytes encryptedGasOutput, bytes adapterData)";
export declare const VAULT_BATCH_ITEM_TUPLE = "(bytes32 root, bytes32[3] inputNullifiers, bytes32[3] outputCommitments, uint256 publicAmount, bytes32 extDataHash)";
/** SottoVault: one shielded pool (one tree) for every token */
export declare const vaultAbi: readonly [{
    readonly name: "NewCommitment";
    readonly type: "event";
    readonly inputs: readonly [{
        readonly type: "bytes32";
        readonly name: "commitment";
    }, {
        readonly type: "uint256";
        readonly name: "index";
    }, {
        readonly type: "bytes";
        readonly name: "encryptedOutput";
    }];
}, {
    readonly name: "NewNullifier";
    readonly type: "event";
    readonly inputs: readonly [{
        readonly type: "bytes32";
        readonly name: "nullifier";
    }];
}, {
    readonly name: "Shielded";
    readonly type: "event";
    readonly inputs: readonly [{
        readonly type: "address";
        readonly name: "token";
        readonly indexed: true;
    }, {
        readonly type: "address";
        readonly name: "from";
        readonly indexed: true;
    }, {
        readonly type: "uint256";
        readonly name: "amount";
    }, {
        readonly type: "uint256";
        readonly name: "protocolFee";
    }];
}, {
    readonly name: "Unshielded";
    readonly type: "event";
    readonly inputs: readonly [{
        readonly type: "address";
        readonly name: "token";
        readonly indexed: true;
    }, {
        readonly type: "address";
        readonly name: "to";
        readonly indexed: true;
    }, {
        readonly type: "uint256";
        readonly name: "amount";
    }, {
        readonly type: "uint256";
        readonly name: "protocolFee";
    }, {
        readonly type: "bool";
        readonly name: "viaAdapter";
    }];
}, {
    readonly name: "TokenSet";
    readonly type: "event";
    readonly inputs: readonly [{
        readonly type: "address";
        readonly name: "token";
        readonly indexed: true;
    }, {
        readonly type: "bool";
        readonly name: "enabled";
    }, {
        readonly type: "bool";
        readonly name: "blocked";
    }];
}, {
    readonly name: "nextIndex";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [];
    readonly outputs: readonly [{
        readonly type: "uint32";
    }];
}, {
    readonly name: "getLastRoot";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [];
    readonly outputs: readonly [{
        readonly type: "bytes32";
    }];
}, {
    readonly name: "isKnownRoot";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "bytes32";
    }];
    readonly outputs: readonly [{
        readonly type: "bool";
    }];
}, {
    readonly name: "isSpent";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "bytes32";
    }];
    readonly outputs: readonly [{
        readonly type: "bool";
    }];
}, {
    readonly name: "isTokenAllowed";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "address";
    }];
    readonly outputs: readonly [{
        readonly type: "bool";
    }];
}, {
    readonly name: "tokenEnabled";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "address";
    }];
    readonly outputs: readonly [{
        readonly type: "bool";
    }];
}, {
    readonly name: "transact";
    readonly type: "function";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly type: "tuple";
        readonly components: readonly [{
            readonly type: "bytes";
            readonly name: "proof";
        }, {
            readonly type: "bytes32";
            readonly name: "root";
        }, {
            readonly type: "bytes32[3]";
            readonly name: "inputNullifiers";
        }, {
            readonly type: "bytes32[3]";
            readonly name: "outputCommitments";
        }, {
            readonly type: "uint256";
            readonly name: "publicAmount";
        }, {
            readonly type: "bytes32";
            readonly name: "extDataHash";
        }];
        readonly name: "proof";
    }, {
        readonly type: "tuple";
        readonly components: readonly [{
            readonly type: "address";
            readonly name: "recipient";
        }, {
            readonly type: "int256";
            readonly name: "extAmount";
        }, {
            readonly type: "address";
            readonly name: "token";
        }, {
            readonly type: "address";
            readonly name: "relayer";
        }, {
            readonly type: "uint256";
            readonly name: "fee";
        }, {
            readonly type: "address";
            readonly name: "gasToken";
        }, {
            readonly type: "uint256";
            readonly name: "gasFee";
        }, {
            readonly type: "bytes";
            readonly name: "encryptedOutput1";
        }, {
            readonly type: "bytes";
            readonly name: "encryptedOutput2";
        }, {
            readonly type: "bytes";
            readonly name: "encryptedGasOutput";
        }, {
            readonly type: "bytes";
            readonly name: "adapterData";
        }];
        readonly name: "extData";
    }];
    readonly outputs: readonly [];
}, {
    readonly name: "transactBatch";
    readonly type: "function";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly type: "bytes";
        readonly name: "aggregateProof";
    }, {
        readonly type: "tuple[]";
        readonly components: readonly [{
            readonly type: "bytes32";
            readonly name: "root";
        }, {
            readonly type: "bytes32[3]";
            readonly name: "inputNullifiers";
        }, {
            readonly type: "bytes32[3]";
            readonly name: "outputCommitments";
        }, {
            readonly type: "uint256";
            readonly name: "publicAmount";
        }, {
            readonly type: "bytes32";
            readonly name: "extDataHash";
        }];
        readonly name: "items";
    }, {
        readonly type: "tuple[]";
        readonly components: readonly [{
            readonly type: "address";
            readonly name: "recipient";
        }, {
            readonly type: "int256";
            readonly name: "extAmount";
        }, {
            readonly type: "address";
            readonly name: "token";
        }, {
            readonly type: "address";
            readonly name: "relayer";
        }, {
            readonly type: "uint256";
            readonly name: "fee";
        }, {
            readonly type: "address";
            readonly name: "gasToken";
        }, {
            readonly type: "uint256";
            readonly name: "gasFee";
        }, {
            readonly type: "bytes";
            readonly name: "encryptedOutput1";
        }, {
            readonly type: "bytes";
            readonly name: "encryptedOutput2";
        }, {
            readonly type: "bytes";
            readonly name: "encryptedGasOutput";
        }, {
            readonly type: "bytes";
            readonly name: "adapterData";
        }];
        readonly name: "exts";
    }];
    readonly outputs: readonly [];
}, {
    readonly name: "BATCH_SIZE";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [];
    readonly outputs: readonly [{
        readonly type: "uint256";
    }];
}, {
    readonly name: "BatchItemSkipped";
    readonly type: "event";
    readonly inputs: readonly [{
        readonly type: "uint256";
        readonly name: "index";
        readonly indexed: true;
    }, {
        readonly type: "bytes";
        readonly name: "reason";
    }];
}, {
    readonly name: "shield";
    readonly type: "function";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly type: "address";
        readonly name: "token";
    }, {
        readonly type: "uint256";
        readonly name: "amount";
    }, {
        readonly type: "uint256";
        readonly name: "notePubkey";
    }, {
        readonly type: "uint256";
        readonly name: "blinding";
    }, {
        readonly type: "bytes";
        readonly name: "encryptedOutput";
    }];
    readonly outputs: readonly [];
}, {
    readonly name: "shieldTwo";
    readonly type: "function";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly type: "address";
        readonly name: "token";
    }, {
        readonly type: "tuple";
        readonly components: readonly [{
            readonly type: "uint256";
            readonly name: "amount";
        }, {
            readonly type: "uint256";
            readonly name: "notePubkey";
        }, {
            readonly type: "uint256";
            readonly name: "blinding";
        }, {
            readonly type: "bytes";
            readonly name: "encryptedOutput";
        }];
        readonly name: "a";
    }, {
        readonly type: "tuple";
        readonly components: readonly [{
            readonly type: "uint256";
            readonly name: "amount";
        }, {
            readonly type: "uint256";
            readonly name: "notePubkey";
        }, {
            readonly type: "uint256";
            readonly name: "blinding";
        }, {
            readonly type: "bytes";
            readonly name: "encryptedOutput";
        }];
        readonly name: "b";
    }];
    readonly outputs: readonly [];
}, {
    readonly name: "setToken";
    readonly type: "function";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly type: "address";
        readonly name: "token";
    }, {
        readonly type: "bool";
        readonly name: "enabled";
    }, {
        readonly type: "bool";
        readonly name: "blocked";
    }];
    readonly outputs: readonly [];
}, {
    readonly name: "setTokenVerifier";
    readonly type: "function";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly type: "address";
        readonly name: "v";
    }];
    readonly outputs: readonly [];
}];
export declare const hubAbi: readonly [{
    readonly name: "PoolSet";
    readonly type: "event";
    readonly inputs: readonly [{
        readonly type: "address";
        readonly name: "token";
    }, {
        readonly type: "address";
        readonly name: "pool";
    }, {
        readonly type: "bool";
        readonly name: "enabled";
    }];
}, {
    readonly name: "isPool";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "address";
    }];
    readonly outputs: readonly [{
        readonly type: "bool";
    }];
}, {
    readonly name: "poolOf";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "address";
    }];
    readonly outputs: readonly [{
        readonly type: "address";
    }];
}, {
    readonly name: "shieldFee";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "address";
    }, {
        readonly type: "uint256";
    }];
    readonly outputs: readonly [{
        readonly type: "uint256";
    }];
}, {
    readonly name: "unshieldFee";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "address";
    }, {
        readonly type: "uint256";
    }];
    readonly outputs: readonly [{
        readonly type: "uint256";
    }];
}];
export declare const erc20Abi: readonly [{
    readonly name: "symbol";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [];
    readonly outputs: readonly [{
        readonly type: "string";
    }];
}, {
    readonly name: "decimals";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [];
    readonly outputs: readonly [{
        readonly type: "uint8";
    }];
}, {
    readonly name: "balanceOf";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "address";
    }];
    readonly outputs: readonly [{
        readonly type: "uint256";
    }];
}, {
    readonly name: "allowance";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "address";
    }, {
        readonly type: "address";
    }];
    readonly outputs: readonly [{
        readonly type: "uint256";
    }];
}, {
    readonly name: "approve";
    readonly type: "function";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly type: "address";
    }, {
        readonly type: "uint256";
    }];
    readonly outputs: readonly [{
        readonly type: "bool";
    }];
}, {
    readonly name: "deposit";
    readonly type: "function";
    readonly stateMutability: "payable";
    readonly inputs: readonly [];
    readonly outputs: readonly [];
}];
/** SottoVault large-exit delay (VaultExits): exits above a token's threshold / window budget wait 24 h */
export declare const vaultExitsAbi: readonly [{
    readonly name: "ExitQueued";
    readonly type: "event";
    readonly inputs: readonly [{
        readonly type: "uint256";
        readonly name: "id";
        readonly indexed: true;
    }, {
        readonly type: "address";
        readonly name: "token";
        readonly indexed: true;
    }, {
        readonly type: "address";
        readonly name: "recipient";
        readonly indexed: true;
    }, {
        readonly type: "uint256";
        readonly name: "amount";
    }, {
        readonly type: "uint64";
        readonly name: "releaseAt";
    }];
}, {
    readonly name: "ExitStopped";
    readonly type: "event";
    readonly inputs: readonly [{
        readonly type: "uint256";
        readonly name: "id";
        readonly indexed: true;
    }, {
        readonly type: "address";
        readonly name: "by";
    }, {
        readonly type: "uint64";
        readonly name: "until";
    }];
}, {
    readonly name: "ExitResumed";
    readonly type: "event";
    readonly inputs: readonly [{
        readonly type: "uint256";
        readonly name: "id";
        readonly indexed: true;
    }, {
        readonly type: "address";
        readonly name: "by";
    }];
}, {
    readonly name: "ExitReleased";
    readonly type: "event";
    readonly inputs: readonly [{
        readonly type: "uint256";
        readonly name: "id";
        readonly indexed: true;
    }];
}, {
    readonly name: "ExitLimitsAnnounced";
    readonly type: "event";
    readonly inputs: readonly [{
        readonly type: "address";
        readonly name: "token";
        readonly indexed: true;
    }, {
        readonly type: "uint128";
        readonly name: "threshold";
    }, {
        readonly type: "uint128";
        readonly name: "windowCap";
    }, {
        readonly type: "uint64";
        readonly name: "effectiveAt";
    }];
}, {
    readonly name: "GuardianSet";
    readonly type: "event";
    readonly inputs: readonly [{
        readonly type: "address";
        readonly name: "guardian";
    }];
}, {
    readonly name: "isNormalExit";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "address";
        readonly name: "token";
    }, {
        readonly type: "uint256";
        readonly name: "amount";
    }];
    readonly outputs: readonly [{
        readonly type: "bool";
    }];
}, {
    readonly name: "exitLimitsOf";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "address";
        readonly name: "token";
    }];
    readonly outputs: readonly [{
        readonly type: "uint128";
        readonly name: "threshold";
    }, {
        readonly type: "uint128";
        readonly name: "windowCap";
    }];
}, {
    readonly name: "exitBudget";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "address";
        readonly name: "token";
    }];
    readonly outputs: readonly [{
        readonly type: "uint256";
    }];
}, {
    readonly name: "exitCount";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [];
    readonly outputs: readonly [{
        readonly type: "uint256";
    }];
}, {
    readonly name: "exits";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "uint256";
        readonly name: "id";
    }];
    readonly outputs: readonly [{
        readonly type: "tuple";
        readonly components: readonly [{
            readonly type: "address";
            readonly name: "token";
        }, {
            readonly type: "address";
            readonly name: "recipient";
        }, {
            readonly type: "uint128";
            readonly name: "amount";
        }, {
            readonly type: "uint64";
            readonly name: "releaseAt";
        }, {
            readonly type: "bool";
            readonly name: "stopped";
        }, {
            readonly type: "bool";
            readonly name: "done";
        }, {
            readonly type: "uint64";
            readonly name: "stoppedUntil";
        }];
    }];
}, {
    readonly name: "releaseExit";
    readonly type: "function";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly type: "uint256";
        readonly name: "id";
    }];
    readonly outputs: readonly [];
}, {
    readonly name: "guardian";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [];
    readonly outputs: readonly [{
        readonly type: "address";
    }];
}];
