// Door VI: one function tool and the loop that runs it.
// Usage: npm run tool   (or npm run tool -- "Add a scarf for my sister to the gift list.")
// Write your own tool: add it to `tools` and to `runTool` below.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import type OpenAI from "openai";
import { MODEL, createClient, loadConfig, systemMessage } from "./lib/client.js";
import { GIFTS_PATH, logTurn } from "./lib/log.js";

type Gift = { person: string; gift: string; added: string };

const tools: OpenAI.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "add_to_gift_list",
      description: "Add a gift idea for a person to the user's gift list.",
      parameters: {
        type: "object",
        properties: {
          person: { type: "string", description: "Who the gift is for" },
          gift: { type: "string", description: "The gift idea" },
        },
        required: ["person", "gift"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "check_crypto_price",
      description: "Fetch the latest cryptocurrency price in US dollars.",
      parameters: {
        type: "object",
        properties: {
          symbol: {
            type: "string",
            description: "Cryptocurrency symbol, such as BTC, ETH or SOL",
          },
        },
        required: ["symbol"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "check_contract_risk",
      description: "Check an EVM token contract for security risks using GoPlus.",
      parameters: {
        type: "object",
        properties: {
          chain_id: {
            type: "string",
            description: "Blockchain ID. Ethereum 1, BNB Chain 56, Polygon 137, Arbitrum 42161, Base 8453.",
          },
          contract_address: {
            type: "string",
            description: "The token contract address to investigate.",
          },
        },
        required: ["chain_id", "contract_address"],
      },
    },
  },
];
function readGifts(): Gift[] {
  return existsSync(GIFTS_PATH) ? (JSON.parse(readFileSync(GIFTS_PATH, "utf8")) as Gift[]) : [];
}
async function runTool(name: string, rawArgs: string): Promise<string> {
  if (name === "add_to_gift_list") {
    const args = JSON.parse(rawArgs || "{}") as Partial<Gift>;

    if (!args.person || !args.gift) {
      return JSON.stringify({ ok: false, error: "person and gift are required" });
    }

    const gifts = readGifts();
    gifts.push({
      person: args.person,
      gift: args.gift,
      added: new Date().toISOString()
    });

    mkdirSync("data", { recursive: true });
    writeFileSync(GIFTS_PATH, JSON.stringify(gifts, null, 2));

    return JSON.stringify({
      ok: true,
      count: gifts.length,
      list: gifts.map((g) => `${g.person}: ${g.gift}`)
    });
  }

  if (name === "check_crypto_price") {
    const args = JSON.parse(rawArgs || "{}") as { symbol?: string };
    const symbol = args.symbol?.trim().toUpperCase();

    if (!symbol) {
      return JSON.stringify({ ok: false, error: "A cryptocurrency symbol is required." });
    }

    try {
      const response = await fetch(
        `https://api.binance.com/api/v3/ticker/price?symbol=${symbol}USDT`
      );

      if (!response.ok) {
        return JSON.stringify({ ok: false, error: `Could not find ${symbol} on Binance.` });
      }

      const data = await response.json() as { price: string };

      return JSON.stringify({
        ok: true,
        symbol,
        price: data.price,
        currency: "USDT",
        source: "Binance"
      });
    } catch {
      return JSON.stringify({ ok: false, error: "Unable to fetch the cryptocurrency price." });
    }
  }

  if (name === "check_contract_risk") {
    const args = JSON.parse(rawArgs || "{}") as {
      chain_id?: string;
      contract_address?: string;
    };

    const chainId = args.chain_id?.trim();
    const address = args.contract_address?.trim();

    const supportedChains = ["1", "56", "137", "42161", "8453"];

    if (!chainId || !supportedChains.includes(chainId)) {
      return JSON.stringify({
        ok: false,
        error: "Unsupported chain. Use Ethereum 1, BNB 56, Polygon 137, Arbitrum 42161 or Base 8453."
      });
    }

    if (!address || !/^0x[a-fA-F0-9]{40}$/.test(address)) {
      return JSON.stringify({
        ok: false,
        error: "Please provide a valid EVM contract address."
      });
    }

    try {
      const url = new URL(
        `https://api.gopluslabs.io/api/v1/token_security/${chainId}`
      );

      url.searchParams.set("contract_addresses", address.toLowerCase());

      const response = await fetch(url.toString());

      if (!response.ok) {
        return JSON.stringify({
          ok: false,
          error: `GoPlus API returned HTTP ${response.status}.`
        });
      }

      const data = await response.json() as {
        code: number;
        message: string;
        result?: Record<string, Record<string, unknown>>;
      };

      if (data.code !== 1) {
        return JSON.stringify({
          ok: false,
          error: data.message || "GoPlus security check failed."
        });
      }

      const result = data.result?.[address.toLowerCase()];

      if (!result) {
        return JSON.stringify({
          ok: false,
          error: "No security information found for this contract."
        });
      }

      return JSON.stringify({
        ok: true,
        source: "GoPlus Security",
        chain_id: chainId,
        contract_address: address,
        token_name: result.token_name,
        token_symbol: result.token_symbol,
        is_open_source: result.is_open_source,
        is_honeypot: result.is_honeypot,
        cannot_buy: result.cannot_buy,
        cannot_sell_all: result.cannot_sell_all,
        buy_tax: result.buy_tax,
        sell_tax: result.sell_tax,
        is_mintable: result.is_mintable,
        hidden_owner: result.hidden_owner,
        can_take_back_ownership: result.can_take_back_ownership,
        owner_change_balance: result.owner_change_balance,
        is_proxy: result.is_proxy,
        is_blacklisted: result.is_blacklisted,
        note: result.note,
        other_potential_risks: result.other_potential_risks
      });

    } catch {
      return JSON.stringify({
        ok: false,
        error: "Unable to connect to GoPlus Security API."
      });
    }
  }

  return JSON.stringify({
    ok: false,
    error: `unknown tool ${name}`
  });
}

const config = loadConfig();
const client = createClient(config);
const messages: OpenAI.ChatCompletionMessageParam[] = [
  {
    role: "system",
    content: `${systemMessage(config)}
You can:
1. Add gifts using add_to_gift_list.
2. Fetch cryptocurrency prices using check_crypto_price.
3. Investigate EVM token contract security using check_contract_risk.

When a user provides a blockchain and token contract address and asks for a security check, use check_contract_risk. Explain the returned risks clearly. Never describe a token as completely safe based only on this scan.`,
  },
];
async function turn(text: string): Promise<void> {
  messages.push({ role: "user", content: text });
  logTurn("user", text);
  // The model may call tools a few times before it answers in words.
  for (let step = 0; step < 5; step++) {
    const res = await client.chat.completions.create({ model: MODEL, messages, tools });
    const msg = res.choices[0]?.message;
    if (!msg) return;
    messages.push(msg);
    const calls = msg.tool_calls ?? [];
    if (!calls.length) {
      const reply = msg.content ?? "";
      console.log(`${config.name}: ${reply}\n`);
      logTurn("assistant", reply);
      return;
    }
    for (const call of calls) {
      if (call.type !== "function") continue;
      const result = await runTool(call.function.name, call.function.arguments);
      console.log(`  [tool] ${call.function.name}(${call.function.arguments}) -> ${result}`);
      messages.push({ role: "tool", tool_call_id: call.id, content: result });
    }
  }
}

const once = process.argv.slice(2).join(" ").trim();
if (once) {
  await turn(once);
} else {
  console.log(`Ask ${config.name} to add something to your gift list. Type /exit to stop.`);
  console.log(`Try: Add a scarf for my sister to the gift list.\n`);
  const rl = createInterface({ input: stdin, output: stdout });
  while (true) {
    let text: string;
    try {
      text = (await rl.question("You: ")).trim();
    } catch {
      break;
    }
    if (!text) continue;
    if (text === "/exit" || text === "/quit") break;
    try {
      await turn(text);
    } catch (err) {
      console.error(`[error] ${(err as Error).message}`);
    }
  }
  rl.close();
}
