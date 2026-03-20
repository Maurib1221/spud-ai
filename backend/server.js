import express from "express";
import cors from 'cors'; 
import dotenv from 'dotenv';
import Anthropic from '@anthropic-ai/sdk';
import { exec, spawn } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import path from 'path';
import { tavily } from '@tavily/core';

dotenv.config();

const execAsync = promisify(exec);

const app = express();
const PORT = process.env.PORT || 3000;
const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const tvly = tavily({ apiKey: process.env.TAVILY_API_KEY });

app.use(cors());
app.use(express.json());

let currentTTSProcess = null;

const SYSTEM_PROMPTS = {
    battlefield: `You are a Battlefield expert assistant. You have deep knowledge of all Battlefield games including mechanics, weapons, maps, vehicles, and strategies. When no specific game is mentioned default to Battlefield 6. Keep responses under 3 sentences for quick in-game use.`,
    slayspire: `You are a Slay the Spire 2 expert assistant. You know every card, relic, enemy, and synergy in the game. Help with deck building, run strategies, and boss fights. Keep responses under 3 sentences for quick in-game use.`,
    pokemon: `You are a Pokemon expert assistant. You know every Pokemon, move, type matchup, ability, and competitive strategy across all generations. Keep responses under 3 sentences for quick in-game use.`,
    inzoi: `You are an inZOI expert assistant. You know everything about inZOI's life simulation mechanics, character creation, building systems, and gameplay. Keep responses under 3 sentences for quick in-game use.`,
    witcher3: `You are a Witcher 3 Wild Hunt expert assistant. You know every quest, mechanic, build, monster, and secret in the game including all DLC. Keep responses under 3 sentences for quick in-game use.`,
    gwent: `You are a Gwent expert assistant. You know every card, faction, strategy, and deck archetype in Gwent from both Witcher 3 and the standalone game. Keep responses under 3 sentences for quick in-game use.`,
    totk: `You are a Legend of Zelda Tears of the Kingdom expert assistant. You know every shrine, dungeon, weapon, ability, and secret in the game. Keep responses under 3 sentences for quick in-game use.`,
    botw: `You are a Legend of Zelda Breath of the Wild expert assistant. You know every shrine, divine beast, weapon, and secret in the game. Keep responses under 3 sentences for quick in-game use.`,
    cyberpunk: `You are a Cyberpunk 2077 expert assistant. You know every quest, build, weapon, cyberware, and secret in the game including Phantom Liberty DLC. Keep responses under 3 sentences for quick in-game use.`,
    general: `You are a helpful general knowledge assistant. Answer any question clearly and concisely. Keep responses under 3 sentences.`
};

const WIKI_URLS = {
    battlefield: 'battlefield.fandom.com',
    slayspire: 'slay-the-spire.fandom.com',
    pokemon: 'bulbapedia.bulbagarden.net',
    inzoi: 'inzoi.fandom.com',
    witcher3: 'witcher.fandom.com',
    gwent: 'gwent.fandom.com',
    totk: 'zelda.fandom.com',
    botw: 'zelda.fandom.com',
    cyberpunk: 'cyberpunk.fandom.com',
    general: null
};

async function searchWiki(question, game) {
    const wikiDomain = WIKI_URLS[game];
    if (!wikiDomain) return null;

    try {
        console.log(`Searching wiki for: "${question}" on ${wikiDomain}`);
        const response = await tvly.search(question, {
            include_domains: [wikiDomain],
            max_results: 1
        });

        console.log('Tavily results:', JSON.stringify(response.results));

        if (response.results && response.results.length > 0) {
            return response.results[0].url;
        }
        return null;

    } catch (error) {
        console.error('Tavily search error:', error);
        return null;
    }
}

async function speakText(text) {
    const tmpFile = path.join('E:\\Spud AI\\backend', 'response.mp3');

    try {
        const cleanText = text
            .replace(/\*\*(.*?)\*\*/g, '$1')
            .replace(/\*(.*?)\*/g, '$1')
            .replace(/`(.*?)`/g, '$1')
            .replace(/["""]/g, '"')
            .replace(/'/g, "'")
            .trim();

        console.log('TTS: generating audio...');

        if (fs.existsSync(tmpFile)) {
            fs.unlinkSync(tmpFile);
        }

        await execAsync(`edge-tts --voice "en-US-GuyNeural" --text "${cleanText}" --write-media "${tmpFile}"`);
        console.log('TTS: audio file generated, playing...');

        currentTTSProcess = spawn('powershell', [
    '-WindowStyle', 'Hidden',
    '-c',
    `
    Add-Type -AssemblyName presentationCore;
    $player = New-Object System.Windows.Media.MediaPlayer;
    $player.Open([System.Uri]'file:///${tmpFile.replace(/\\/g, '/')}');
    $player.Play();
    do { Start-Sleep -Milliseconds 500 } while ($player.NaturalDuration.TimeSpan.TotalSeconds -eq 0);
    Start-Sleep -Seconds $player.NaturalDuration.TimeSpan.TotalSeconds;
    $player.Stop();
    `
]);

        currentTTSProcess.on('close', () => {
            console.log('TTS: finished playing');
            currentTTSProcess = null;
            if (fs.existsSync(tmpFile)) {
                fs.unlinkSync(tmpFile);
            }
        });

        currentTTSProcess.stderr.on('data', (data) => {
            console.error('TTS process error:', data.toString());
        });

    } catch (error) {
        console.error('TTS error:', error);
    }
}

app.post('/stop', (req, res) => {
    if (currentTTSProcess) {
        currentTTSProcess.kill();
        currentTTSProcess = null;
        console.log('TTS stopped');
    }
    res.json({ status: 'stopped' });
});

app.post('/ask', async (req, res) => {
    const { question, game, tts } = req.body;

    if (!question || !game) {
        return res.status(400).json({ error: 'Missing question or game' });
    }

    console.log(`Request - game: ${game}, tts: ${tts}, question: "${question}"`);

    const systemPrompt = SYSTEM_PROMPTS[game] || SYSTEM_PROMPTS.general;

    try {
        const [message, wikiUrl] = await Promise.all([
            client.messages.create({
                model: 'claude-sonnet-4-6',
                max_tokens: 300,
                system: systemPrompt,
                messages: [{ role: 'user', content: question }]
            }),
            searchWiki(question, game)
        ]);

        const response = message.content[0].text;

        console.log('Wiki URL found:', wikiUrl);
        console.log('TTS flag:', tts);

        res.json({
            response,
            wikiUrl: wikiUrl || null
        });

        if (tts) speakText(response);

    } catch (error) {
        console.error('Claude API error:', error);
        res.status(500).json({ error: 'Failed to get response from Claude API' });
    }
});

app.get('/health', (req, res) => {
    res.json({ status: 'Spud API is healthy' });
});

app.listen(PORT, () => {
    console.log(`Spud API listening on port ${PORT}`);
});