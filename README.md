# FOICE VANTASY (Web Rebuild)

A faithful 16-bit retro web rebuild inspired by Square Enix's classic 2010 audio-summoning RPG **Voice Fantasy**, built with pure HTML5 Canvas, Web Audio API real-time microphone analysis, chopped voice battle cries, and synthesized chiptune music — zero external dependencies required.

## How to Run

1. Open Terminal in this folder and run:
   ```bash
   python3 serve.py
   ```
2. Your browser will open **`http://localhost:8080`**.
3. Allow microphone access when prompted so your real voice generates fighters and powers their battle cries! *(If you don't have a microphone connected, use the **Test Voice** buttons on the Summon screen.)*

## Classic 2010 Modes Included

- **Fight Together (Local PvP)**
  - **Solo Match (1 vs 1):** Record two voices and watch them duel automatically.
  - **Tag Match (2 vs 2):** Build two pairs of voice fighters for classic RPG party synergy.
- **Vs. Com (Single Player)**
  - **Demon King:** Send 1 or 2 voice heroes through 3 monster waves to face the 2-Form Demon King!
  - **The Premium Mode:** Endless escalating monster waves with persistent High Score tracking.

## Voice Summoning Tips

Your fighter's **Job, Level, Stats, Rank, and Personality** are determined directly by your voice's **Pitch (Hz), Volume, Vibrato, and Grit**:
- **Deep & Loud:** Warrior, Monk, Dark Knight
- **Balanced & Clear:** Dragon Knight, Paladin
- **High & Soft:** Black Mage, White Mage
- **Quick Sharp Burst:** Ninja
- **Singing / Vibrato:** Voice Bard
- **Growl / Cough / Roar:** Echo Beast (Wildcard Monster)
