import { type Address, type Hex } from 'viem';
import { type KVStore } from './scheduler.js';
/** transactions on record, in one entry and in all of them (about 100 bytes each) */
export declare const OPEN_LIMITS: {
    entry: number;
    all: number;
};
/** what went through is kept so long, and so many of them. An action that began before one was forgotten is not handed over */
export declare const DONE_LIMITS: {
    ms: number;
    count: number;
};
/** how long a read or write of the record may take, and the wait for another one, each */
export declare const STORE_WAIT: {
    ms: number;
};
/** what makes two actions the same */
export interface ActionId {
    kind: 'send' | 'withdraw' | 'swap' | 'adapter';
    token: Address;
    /** the recipient, the token bought, or the adapter */
    with: string;
    /** the amount asked for, also as it was rounded */
    amounts: bigint[];
    /** a sale of a share of the position (basis points): the same share is the same sale, whatever the position is by then */
    share?: number;
}
/** one transaction that was handed to the relayer, or is about to be */
export interface OpenProof {
    nullifiers: Hex[];
    /** its first output: enough to tell whether it landed */
    commitments: Hex[];
    /** a ticket: the order that came with the proof (SpendFingerprints.order) */
    order?: Hex;
    refused?: boolean;
    /** its action ended well, on the relayer's word alone: no news when it turns out to be on chain */
    told?: boolean;
    /** unix ms */
    at: number;
}
export interface OpenAction {
    id: string;
    kind: ActionId['kind'];
    token: Address;
    with: string;
    amounts: string[];
    share?: number;
    open: OpenProof[];
    /** withdrawals: the indexes of the one-time addresses they would pay */
    fresh?: number[];
}
type Same = Pick<OpenAction, 'kind' | 'token' | 'with' | 'amounts' | 'share'>;
/** the end of an action that went through, or whose earlier try did. `by`: the client that knows */
type Done = Same & {
    seq: number;
    at: number;
    by: string;
};
interface State {
    /** the number of the last end */
    seq: number;
    open: OpenAction[];
    done: Done[];
    /** client -> the last of its ends that `done` does not have any more */
    gone: Record<string, {
        seq: number;
        at: number;
    }>;
}
/** what an action knows: the ends up to this number, and that none later than `since` (unix ms) can be one it waited for */
interface Look {
    seq: number;
    since: number;
}
/** 'told': it landed, and its own action said so */
export type ProofEnd = 'landed' | 'told' | 'dead' | 'open';
/** what became of each transaction of these entries */
type Ended = (xs: readonly OpenAction[]) => Promise<ProofEnd[][]>;
type Fingerprints = {
    nullifiers: readonly Hex[];
    commitments?: readonly Hex[];
    order?: Hex;
};
/** one proof, or one order of a ticket's proof */
export declare const proofKey: (p: Fingerprints) => string;
/** the error of an action whose store cannot be used before anything was handed over */
export declare const unusable: (cause: unknown) => Error;
export declare class OpenActions {
    private readonly store;
    /** this client among those that share the record */
    readonly me: string;
    /** entries of calls of this wallet object that still run and repeat nothing -> when they began */
    private readonly running;
    /**
     * How actions of this client ended, as changes of the record that the store does not have yet. A write that fails must not lose
     * one: without the entry and without the line that it went through, a slow second tab would do the same again. So the next
     * change makes them too. Until then the entry is still in the store, where other tabs find it
     */
    private owed;
    /** actions of this client that failed: the next same one may be their second try. `entry`: what they left on record */
    private failed;
    private readonly lock;
    /** `scope`: the same for every wallet object of this account, on every tab */
    constructor(store: KVStore, scope: string);
    /** read every time: another tab of the wallet may have had the first try */
    state(): Promise<State>;
    private stored;
    list(): Promise<OpenAction[]>;
    private save;
    /**
     * `fn` changes the record and nobody else does meanwhile. `durable`: it survives a crash once this resolves. `undo`: done
     * instead when the store was so slow that the caller has given up
     */
    change(fn: (s: State) => void, o?: {
        durable?: boolean;
        undo?: (s: State) => void;
    }): Promise<void>;
    /** a change that must not get lost, see `owed`. Never throws */
    owe(fn: (s: State) => void): Promise<void>;
    /**
     * The earlier tries of this action, the latest first. All of them have a note in common, which the next try spends; one
     * without it (a near amount between two that are not near each other) is left out, because it could not be excluded too
     */
    private tries;
    /**
     * Did another client make the same action since `look`, or could it have? Its own ends do not count: two equal calls at the
     * same time in one client are two actions
     */
    overtaken(s: State, id: ActionId, look: Look): boolean;
    /** what an earlier call of this action knew, when this one may be its second try */
    private lookOf;
    /** `entry`: what the failed action left on record */
    failedOne(id: ActionId, look: Look, entry?: string): void;
    /**
     * An action begins. `since`: when the user asked for it (unix ms). `ended`: what became of these entries, asked only when
     * there are too many. Throws NOT_RECORDED, RECORD_DAMAGED, TOO_MANY_OPEN or MADE_ELSEWHERE before anything is made
     */
    begin(opId: string, id: ActionId, ended: Ended, since?: number): Promise<ActionRecord>;
    /**
     * What is known to be over goes: first what can never land, then the oldest that landed, as many as needed. One that is the
     * same as `id` stays: that action is about to report it
     */
    private prune;
    /** the own RPC has the receipt of a transaction with these nullifiers: whatever spends one of them is over */
    confirmed(nullifiers: readonly Hex[], proof: Fingerprints): Promise<void>;
    /**
     * Start a new record in place of one that cannot be read. What the old one knew is lost: an earlier payment in it may still
     * land next to the next one, so the user has to check first. False: the record is fine and stays
     */
    reset(): Promise<boolean>;
}
/** the record of one running action */
export declare class ActionRecord {
    private readonly opId;
    private readonly id;
    readonly tried: readonly OpenAction[];
    private readonly seen;
    private readonly look;
    private readonly all;
    private readonly running;
    /** proofs this action knows of: found at its start, or its own */
    private readonly known;
    private wrote;
    constructor(opId: string, id: ActionId, tried: readonly OpenAction[], seen: ReadonlySet<string>, look: Look, all: OpenActions, running: Map<string, number>);
    /** another client went on with the same action, or is done with it, since this one looked */
    private elsewhere;
    /** this action failed before it handed anything over: the error to report when another client made the same one */
    madeElsewhere(): Promise<Error | undefined>;
    /**
     * Put a proof on record, BEFORE it is handed over: resolves once that survives a crash, throws when it is not on record.
     * `open`: what may still land of the proofs this action knows of
     */
    add(proof: Fingerprints, open: readonly Fingerprints[], fresh?: number): Promise<void>;
    private without;
    /** called off after add(): it was never handed over */
    drop(proof: Fingerprints): Promise<void>;
    /**
     * The action ended. `open`: what may still land of the proofs it knows of; undefined: all of it is over. `done`: it went
     * through, or an earlier try did, and the user is told so. Never throws: what the store does not take now it gets with the
     * next change; if there is none, the entry stays, and the next same action finds out how it ended
     */
    end(o: {
        open?: readonly (Fingerprints & {
            refused?: boolean;
            told?: boolean;
        })[];
        done?: boolean;
        elsewhere?: boolean;
    }): Promise<void>;
}
export {};
