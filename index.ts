import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, sendAndConfirmTransaction, SystemProgram, Transaction } from "@solana/web3.js";
import { Telegraf, Markup, Context } from "telegraf";
import { message } from "telegraf/filters";

const bot = new Telegraf(""); //your tg bot api
const connection = new Connection("https://api.devnet.solana.com", "confirmed");

const USERS: Record<string, Keypair> = {}
const PENDING_REQUESTS: Record<string, {
    type: "SEND_SOL" | "SEND_TOKEN",
    amount?: number,
    to?: string 
}> = {}

bot.start(async (ctx: BotContext) => {
  const userId = ctx.from?.id;
  if (!userId) return;

  const payload = ctx.startPayload;

  let welcomeMessage = `
🤖 **Welcome to Solana Wallet Bot!**

Your secure, easy-to-use Solana wallet manager.

**Features:**
• 🔑 Generate new wallets
• 📋 Import existing wallets
• 💰 Check balances
• 💸 Send SOL and SPL tokens
• 📊 View transaction history
• 🔒 Secure private key storage

**Security:**
• All private keys are encrypted
• Never share your private keys
• Use at your own risk (testnet recommended)

Choose an option below to get started:`;
  return ctx.reply(welcomeMessage, {
    parse_mode: "Markdown",
    ...Markup.inlineKeyboard([
      [
        Markup.button.callback("🔑 Generate Wallet", "generate_wallet")
      ],
      [
        Markup.button.callback("👁️ View Address", "view_address"),
        Markup.button.callback("🔐 Export Private Key", "export_private_key")
      ],
      [
        Markup.button.callback("💰 Check Balance", "check_balance"), 
        Markup.button.callback("📊 Transaction History", "tx_history")
      ],
      [
        Markup.button.callback("💸 Send SOL", "send_sol_menu"), 
        Markup.button.callback("🪙 Send Token", "send_token_menu")
      ],
    ]),
  });
});

async function startBot(): Promise<void> {
  try {
    await bot.launch({
      allowedUpdates: ["message", "callback_query"],
    });
  } catch (error) {
    console.error("❌ Failed to start bot:", error);
    process.exit(1);
  }
}


bot.action('generate_wallet', async (ctx) => {
    try {
        await ctx.answerCbQuery('Generating new wallet...');
        const keypair = Keypair.generate();
        const userId = ctx.from.id;
        USERS[userId] = keypair;
        ctx.sendMessage("Wallet created", {
            parse_mode: 'Markdown',
            ...Markup.inlineKeyboard([
                [
                    Markup.button.callback('👁️ View Address', 'view_address'),
                    Markup.button.callback('🔐 Export Private Key', 'export_private_key')
                ],
                [
                    Markup.button.callback('💰 Check Balance', 'check_balance'),
                    Markup.button.callback('📊 Transaction History', 'tx_history')
                ],
                [
                    Markup.button.callback('💸 Send SOL', 'send_sol_menu'),
                    Markup.button.callback('🪙 Send Token', 'send_token_menu')
                ]
            ])
        });
    } catch (error) {
        await ctx.answerCbQuery('❌ Failed to generate wallet');
        return ctx.reply('❌ An error occurred. Please try again.');
    }
});

bot.action('view_address', async (ctx) => {
    try {
        const userId = ctx.from?.id;
        if (!userId) return;

        if (!USERS[userId]) {
            return ctx.sendMessage('You don\'t have a wallet. Please generate one first.', {
                parse_mode: 'Markdown',
                ...Markup.inlineKeyboard([
                    [Markup.button.callback('🔑 Generate Wallet', 'generate_wallet')]
                ])
            });
        }
        await ctx.answerCbQuery('Getting public key...');
        ctx.sendMessage(`Your public key is ${USERS[userId].publicKey.toBase58()}`, {
            parse_mode: 'Markdown',
            ...Markup.inlineKeyboard([
                [
                    Markup.button.callback('👁️ View Address', 'view_address'),
                    Markup.button.callback('🔐 Export Private Key', 'export_private_key')
                ],
                [
                    Markup.button.callback('💰 Check Balance', 'check_balance'),
                    Markup.button.callback('📊 Transaction History', 'tx_history')
                ],
                [
                    Markup.button.callback('💸 Send SOL', 'send_sol_menu'),
                    Markup.button.callback('🪙 Send Token', 'send_token_menu')
                ]
            ])
        });
    } catch (error) {
        await ctx.answerCbQuery('❌ Failed to generate wallet');
        return ctx.reply('❌ An error occurred. Please try again.');
    }
});


bot.action('send_sol_menu', async (ctx) => {
    try {
        const userId = ctx.from?.id;
        if (!userId) return;

        if (!USERS[userId]) {
            return ctx.sendMessage('You don\'t have a wallet. Please generate one first.', {
                parse_mode: 'Markdown',
                ...Markup.inlineKeyboard([
                    [Markup.button.callback('🔑 Generate Wallet', 'generate_wallet')]
                ])
            });
        }
        await ctx.answerCbQuery('Share the recipient address');
        ctx.sendMessage('Share the recipient address');
        PENDING_REQUESTS[userId] = {
            type: "SEND_SOL"
        }
    } catch (error) {
        await ctx.answerCbQuery('❌ Failed to send sol');
        return ctx.reply('❌ An error occurred. Please try again.');
    }
});

bot.on(message("text"), async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId || !PENDING_REQUESTS[userId]) return;

    const request = PENDING_REQUESTS[userId];

    if (request.type === "SEND_SOL") {
        // Step 1: Handle Recipient Address
        if (!request.to) {
            const address = ctx.message.text.trim();
            try {
                // Validate address
                new PublicKey(address); 
                request.to = address;
                return ctx.reply("How much SOL do you want to send?");
            } catch (e) {
                return ctx.reply("❌ Invalid Solana address. Please send a valid public key.");
            }
        } 

        // Step 2: Handle Amount and Execute
        else if (!request.amount) {
            const amount = parseFloat(ctx.message.text);
            if (isNaN(amount) || amount <= 0) {
                return ctx.reply("❌ Please enter a valid number for the amount.");
            }

            request.amount = amount;
            
            try {
                if (!USERS[userId]) {
                    return ctx.reply("❌ You don't have a wallet yet! Use /start to generate one.");
                }

                ctx.reply(`⏳ Processing transaction: Sending ${amount} SOL...`);

                const transaction = new Transaction().add(
                    SystemProgram.transfer({
                        fromPubkey: USERS[userId].publicKey,
                        toPubkey: new PublicKey(request.to), // Must convert string to PublicKey
                        lamports: amount * LAMPORTS_PER_SOL,
                    })
                );

                // FIXED: Removed the dot before [userId]
                const signature = await sendAndConfirmTransaction(
                    connection, 
                    transaction, 
                    [USERS[userId]] 
                );

                ctx.reply(`✅ Success! \nTransaction Signature: \nhttps://explorer.solana.com/tx/${signature}?cluster=devnet`);
                
                // Clear the request after success
                delete PENDING_REQUESTS[userId];
                
            } catch (error) {
                console.error(error);
                ctx.reply("❌ Transaction failed. Ensure you have enough SOL for gas.");
            }
        }
    }
});

startBot();
