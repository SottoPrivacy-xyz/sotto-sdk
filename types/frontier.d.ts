export declare class Frontier {
    private n;
    private readonly nodes;
    /** `nodes[l]`: the finished subtree of 2^l leaves waiting for its right neighbour (set when bit l of `count` is 1) */
    constructor(n?: number, nodes?: (string | null)[]);
    get count(): number;
    static from(s: {
        count: number;
        nodes: (string | null)[];
    }): Frontier;
    snapshot(): {
        count: number;
        nodes: (string | null)[];
    };
    append(leaf: bigint): void;
    /** the root of exactly the leaves appended so far, as 0x-hex */
    root(): `0x${string}`;
}
