import express from "express";
import cors from 'cors'; 
import dotenv from 'dotenv';
import Anthropic from '@anthropic-ai/sdk';

dotenv.config();

const app = express ();
const PORT = process.env.PORT || 3000;
const client = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY
});

app.use(cors());
app.use(express.json());

const SYSTEM_PROMPT = {
    battlefield: `You are a Battlefield expert assistant. You have deep knowledge of all Battlefield games including mechanics, weapons, maps, vehicles, and strategies. Give concise helpful answers focused on Battlefield gameplay. When specific Battlefield game is not indicated default to Battlefield 6. Keep responses under 3 sentences for quick in-game use.`,
    slayspire: `You are a Slay the Spire 2 expert assistant. You know every card, relic, enemy, and synergy in the game. Help with deck building, run strategies, and boss fights. Keep responses under 3 sentences for quick in-game use.`,
    pokemon: `You are a Pokemon expert assistant. You know every Pokemon, move, type matchup, ability, and competitive strategy across all generations. Keep responses under 3 sentences for quick in-game use.`,
inzoi: `You are an inZOI expert assistant. You know everything about inZOI's life simulation mechanics, character creation, building systems, and gameplay. Keep responses under 3 sentences for quick in-game use.`,
general: `You are a helpful general knowledge assistant. Answer any question clearly and concisely. Keep responses under 3 sentences.`
};

app.post('/ask', async (req, res) => {
    const {question, game} = req.body;

    if (!question || !game) {
        return res.status(400).json({error: 'Missing question or game'});
    }

    const SystemPrompt = SYSTEM_PROMPT[game] || SYSTEM_PROMPT.general;


    try {
        const message = await client.messages.create({
            model: 'claude-sonnet-4-6',
            max_tokens: 300,
            system: SystemPrompt,
            messages: [{role: 'user', content: question}]
        });
        const response = message.content[0].text;
        res.json({response});
    } catch (error) {
        console.error('Claude API error:', error);
        res.status(500).json({error: 'Failed to get response from Claude API'});
    }
});

app.get('/health', (req, res) => {
    res.json({status: 'Spud API is healthy'});
});

app.listen(PORT, () => {
    console.log(`Spud API listening on port ${PORT}`);
});

