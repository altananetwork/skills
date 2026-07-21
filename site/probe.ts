import { createPublicClient, http, decodeFunctionData, parseAbi } from "viem";
import { bsc } from "viem/chains";
const c = createPublicClient({ chain: bsc, transport: http("http://127.0.0.1:8561") });
const TM2 = "0x5c952063c7fc8610ffdb798152d69f0b9550762b";
const tip = await c.getBlockNumber();
const buyAbi = parseAbi([
  "function buyTokenAMAP(address token, uint256 funds, uint256 minAmount)",
  "function buyTokenAMAP(address token, address to, uint256 funds, uint256 minAmount)",
]);
const found: any[] = [];
for (let b = tip; b > tip - 120n && found.length < 4; b--) {
  const blk = await c.getBlock({ blockNumber: b, includeTransactions: true });
  for (const tx of blk.transactions as any[]) {
    if ((tx.to ?? "").toLowerCase() !== TM2) continue;
    const s = tx.input.slice(0,10);
    if (s === "0x87f27655" || s === "0x7f79f6df") {
      let dec: any; try { dec = decodeFunctionData({ abi: buyAbi, data: tx.input }); } catch {}
      found.push({ hash: tx.hash, selector: s, value: tx.value.toString(), args: dec?.args?.map((a:any)=>a.toString()) });
      if (found.length >= 4) break;
    }
  }
}
console.log(JSON.stringify(found, null, 2));
// For the first token, inspect its raisedToken via TokenManager2 _tokenInfos and Helper3
