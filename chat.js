/* ============================================================
   ROBUST BOT PERSONALITIES, NLP + SPELL-CHECK, TONE ANALYZER,
   LIVE POSITION AWARENESS, 48 JOKES, MULTI-BOT CFG ENGINE &
   DYNAMIC SLOW-READER SCREEN-TIME ENGINE
   Drop-in replacement — 100% local vanilla JS (zero deps)
   ============================================================ */
(function(global) {
    var bubbleTimers = {};
    var bubbleTokens = { yellow: 0, red: 0, blue: 0, green: 0 };
    var bubbleVisibleUntil = { yellow: 0, red: 0, blue: 0, green: 0 };
    var lastSpokeAt = { yellow: 0, red: 0, blue: 0, green: 0 };
    var lastGlobalSpokeAt = 0;
    var recentLines = [];
    var recentJokes = [];
    var idleTimer = null;
    var idlePokedThisTurn = false;
    var raviSpokeOnSix = false;

    /* ------------------------------------------------------------
       SLOW-READER TIMING CONFIG (~105 WPM + In-Game Glance Buffer)
       ------------------------------------------------------------ */
    var READING_CONFIG = {
        glanceBufferMs: 2800,  // Time to notice the bubble while looking at the board
        msPerChar: 115,        // ~8.7 chars/sec (~105 WPM average slow reader)
        minMs: 4800,           // Minimum time on screen even for 1-2 word quips
        maxMs: 16000,          // Maximum cap for very long jokes/replies
        jokeExtraMs: 1200,     // Extra time to digest a punchline
        endgameExtraMs: 1500   // Extra time for win / losing-excuse lines
    };

    // Per-match playstyle & dice memory (reset in clearAll)
    var styleStats = {
        humanSafeLandings: 0,
        humanChasesOnRavi: 0,
        humanCuts: 0,
        humanStuckTurns: 0,
        turnsSinceStyleComment: 0,
        turnsSinceJoke: 0,
        lastJokeAt: 0,
        sixCounts: { yellow: 0, red: 0, blue: 0, green: 0 }
    };

    function hasOwn(obj, key) {
        return Object.prototype.hasOwnProperty.call(obj, key);
    }

    function pick(arr, historyList, maxHistory) {
        if (!arr || arr.length === 0) return '';
        if (arr.length === 1) return arr[0];
        var hist = historyList || recentLines;
        var cap = maxHistory || 30;
        for (var tries = 0; tries < 10; tries++) {
            var item = arr[Math.floor(Math.random() * arr.length)];
            if (hist.indexOf(item) === -1) {
                hist.push(item);
                if (hist.length > cap) hist.shift();
                return item;
            }
        }
        return arr[Math.floor(Math.random() * arr.length)];
    }

    function randInt(min, max) {
        return Math.floor(min + Math.random() * (max - min + 1));
    }

    function getCurrentSession() {
        return (typeof gameSessionId === 'number') ? gameSessionId : 0;
    }

    // Dynamic per-message duration calculated from exact character length
    function getReadableDuration(text, extraMs) {
        var clean = (text || '').trim().replace(/\s+/g, ' ');
        var charCount = clean.length;
        var rawMs = READING_CONFIG.glanceBufferMs +
            (charCount * READING_CONFIG.msPerChar) +
            (extraMs || 0);
        return Math.max(READING_CONFIG.minMs, Math.min(READING_CONFIG.maxMs, Math.round(rawMs)));
    }

    /* ============================================================
       1. CHARACTER VOCABULARIES
       ============================================================ */

    /* ---- RAVI (Superstar: Talkative, Funny, Cocky & Interesting) ---- */
    var RAVI_LINES = {
        // 48 short funny jokes
        jokes: [
            "Why did the Ludo pawn go to therapy? Too many trust issues on star squares 😂",
            "My dice have one setting: pure emotional damage 😆",
            "I told my pawn to run. It said, 'I only roll, bro' 😂",
            "Why don't pawns ever win debates? They always get sent back to base 😆",
            "Life is like Ludo: one lucky 6 and everyone suddenly hates you 😂",
            "I'm not addicted to Ludo, I'm just in a committed relationship with rolling 1s 😆",
            "What's a Ludo player's cardio? Running away from a pawn 2 steps behind 😂",
            "My pawn is like my Wi-Fi — stuck in the house until I restart it 😆",
            "Why did the dice cross the board? To ruin someone's entire evening 😂",
            "Ludo teaches one truth: friends don't exist past step 20 😆",
            "Three sixes isn't luck, it's the universe nerfing me for being too good 😂",
            "Why do pawns love stars? Rent is free and nobody can evict them 😆",
            "I asked fate for a 6. Fate laughed and handed me a 1 😂",
            "What do you call four pawns in home base? A very expensive waiting room 😆",
            "My strategy is so secret, even I don't know what I'll roll next 😂",
            "I don't hold grudges. I just remember who cut me for 47 turns 😆",
            "Why did the red pawn blush? It saw yellow rushing out of base 😂",
            "Some people lift weights; I lift my mood by cutting your lead pawn 😆",
            "If patience is a virtue, players stuck in base are basically saints 😂",
            "I tried playing politely once. Lost by three turns. Never again 😆",
            "Why is a dice cube so honest? Nothing to hide on six sides 😂",
            "My pawns move slower than a Monday morning without chai 😆",
            "Friendship ends the exact second someone lands 1 step from home 😂",
            "I wrote a song about rolling 2s. It was pretty low-key 😆",
            "What's a pawn's biggest fear? Hearing 'oops' right behind it 😂",
            "My phone battery lasts longer than a pawn on an open square 😆",
            "Why did Ravi bring sunglasses? Because his lead is blinding 😂",
            "If you need a 4, the dice legally have to give you a 5 😆",
            "I told a joke about home base — nobody got out to laugh 😂",
            "Why did the pawn skip the shortcut? Wanted to ruin your turn too 😆",
            "The loudest silence is watching an enemy pawn stop right behind you 😂",
            "I'm on a seafood diet — I see your pawn, I cut it 😆",
            "Why do pros hate 1s? Until they're 1 step from home, then it's art 😂",
            "My dice went to drama school — strictly here for plot twists 😆",
            "I named my pawns Patience, Hope, Regret, and Backup Plan 😂",
            "What do you call a pawn stuck 1 step from home? A statue 😆",
            "Ludo math is brutal: 6 + 6 + 6 literally equals sadness 😂",
            "I don't chase trends, I chase exposed pawns 😆",
            "My dice roll low just to keep me humble 😂",
            "Why is the star square famous? Everyone wants a selfie on it 😆",
            "There are two kinds of players: winners and people blaming the dice 😂",
            "I tried giving your pawn space... then I landed on it 😆",
            "Rolling a 6 on turn 1 hits harder than finding extra fries in the bag 😂",
            "My backup plan needs a backup plan when 3 rivals trail me 😆",
            "Why did the dice visit a doctor? Feeling a little tumbled 😂",
            "In Ludo, revenge is a dish best served with an exact 4 😆",
            "The dice promised me a comeback. Must be stuck in traffic 😂",
            "I'm not bragging, I'm just reading the scoreboard out loud 😆"
        ],

        // Winning & 3-4 pawns about to win (18 lines)
        dominant_or_win: [
            "You can't defeat me 😆",
            "I am the leader 😂",
            "Pack it up, I already won this 😆",
            "Is anyone else even playing? 😂",
            "Crown me right now 😆👑",
            "Too easy! Bring a real challenge 😂",
            "Watch a grandmaster finish the job 😆",
            "Nobody catches Ravi when I'm in front 😂",
            "Game over! Just look at the board 😆",
            "I run this board, you just rent space 😂",
            "My pawns are basically on autopilot to victory 😆",
            "Hope you enjoyed second place 😂",
            "Unstoppable! Better luck next century 😆",
            "All roads lead to Ravi winning 😂",
            "Go ahead, roll a 6... still can't touch me 😆",
            "Should I frame this board and hang it on the wall? 😂",
            "You can forfeit now, I won't judge you 😆",
            "Legend status unlocked — take notes 😂"
        ],

        // Losing excuses (15 lines)
        losing_excuses: [
            "Luck was with you today 🙄",
            "Pure dice luck! My strategy was way better 😂",
            "These dice are 100% rigged against me 😤",
            "Wait, I wasn't even trying seriously 😆",
            "My finger slipped on that turn, doesn't count 😤",
            "You only won because the dice loved you today 🙄",
            "Rematch! Luck never strikes twice 😏",
            "Honestly, the board tilted in your favor 😂",
            "I let you win to keep your confidence up 😆",
            "Zero skill, pure lucky sixes today 😤",
            "I was lagging! Definitely lag 😂",
            "Enjoy the fluke, next match is mine 😏",
            "The dice owe me an apology letter for that ending 🙄",
            "I played the moral victory, you just took the trophy 😂",
            "Call the referee, that last roll was suspicious 😤"
        ],

        // Seeing through tricks & aggressive play (14 lines)
        aggressive_tricks: [
            "I can see through your tricks 😏",
            "Using an aggressive strategy won't take you to a win 😂",
            "Trying to trap me? I read that 4 moves ago 😆",
            "All aggression, zero patience... classic mistake 😂",
            "Chasing my pawns won't win you the race 😏",
            "Nice ambush attempt, too bad I'm smarter 😆",
            "Aggressive moves look cool until you get cut 😂",
            "Think I didn't notice you sneaking up behind me? 😏",
            "Hunting me leaves your own pawns wide open 😆",
            "Playing like a bull in a china shop won't beat Ravi 😂",
            "Bold trap! Let's see how badly it backfires 😏",
            "Keep chasing shadows, I'm playing for the trophy 😆",
            "That sneak attack was louder than a marching band 😂",
            "Cute aggression. Wake me up when you actually have a plan 😏"
        ],

        // Mocking conservative / star-camping play (12 lines)
        conservative_play: [
            "Hiding on stars won't win you the match 😂",
            "Playing super safe, huh? Scared of Ravi? 😆",
            "You can't camp on safe squares forever 😏",
            "Are your pawns on vacation on that star? 😂",
            "Too defensive! You actually have to move to win 😆",
            "Safe, safe, safe... boring! Take a risk 😏",
            "Hiding behind stars tells me you're nervous 😂",
            "Playing ultra-conservative? I'll still catch you 😆",
            "Comfort zone looks cozy, too bad I'm racing ahead 😏",
            "Defense alone doesn't cross the finish line 😂",
            "Should I send a tent for your camping trip on that star? 😆",
            "Play any safer and your pawns will turn into fossils 😂"
        ],

        // Position: Ravi far ahead (8 lines)
        position_ravi_ahead: [
            "You need binoculars to see my lead 😂",
            "Check the board gap... I am the leader 😆",
            "Traffic looks heavy back where you are 😂",
            "Should I slow down so you can catch up? 😆",
            "I'm already drafting my victory speech 😏",
            "Miles ahead! Better pray for triple sixes 😂",
            "I'd wait for you, but my trophy is getting cold 😆",
            "At this pace, I'll finish before your next 6 😂"
        ],

        // Position: Close race (7 lines)
        position_close_race: [
            "Tight race! One mistake and you're done 😏",
            "Neck and neck... this is where Ravi shines 🔥",
            "Getting interesting! Don't blink now 👀",
            "Close board, let's see whose nerves hold up 😏",
            "Nice pace, still not beating my calculation 😆",
            "Ooh drama! Good thing I love pressure 🔥",
            "Tie game vibes — time for me to pull ahead 😏"
        ],

        // Position: Ravi behind (7 lines)
        position_ravi_behind: [
            "Don't get too comfortable up there, I'm coming 👀",
            "Early lead means nothing in Ludo 😏",
            "Enjoy the view at the front, it's temporary 🔥",
            "Classic comeback loading... watch closely 😏",
            "You're ahead only because I'm warming up 😆",
            "Give me two solid rolls and watch that lead vanish 👀",
            "Cute head start! Makes my comeback funnier 😂"
        ],

        // Position: Human parked in Ravi's 1..6 firing zone (7 lines)
        position_human_in_crosshair: [
            "Parking right in front of me? Brave move 😂",
            "Careful... I'm right behind you 👀",
            "One good roll and that pawn goes home 😆",
            "Thanks for walking right into my lane 😏",
            "Hope you didn't get attached to that pawn 😂",
            "My favorite parking spot is right on top of your piece 😆",
            "Ooh, target practice! Stay right there 😏"
        ],

        // Position: Human stuck in home base (6 lines)
        position_human_stuck: [
            "Are your pawns paying rent inside home base? 😂",
            "Still waiting for a 6? Take your time 😆",
            "Let me know when you actually join the board 😂",
            "Base camp looks super comfy today 😆",
            "I can lend you a 6... wait, no I can't 😂",
            "Longest warm-up lap in Ludo history 😆"
        ],

        // Cutting an opponent (12 lines)
        cut_opponent: [
            "Back to home base you go 😂",
            "Oops! Did you need that pawn? 😆",
            "Free ticket back to square one 😂",
            "Boom! Saw that coming 3 turns ago 😏",
            "Don't park in Ravi's lane 😆",
            "Thanks for the bonus roll 😂",
            "Sending your pawn on a little vacation 😆",
            "You left the door wide open 😂",
            "Cut! That's how pros play 😏",
            "Delivery service: returning your pawn to sender 😆",
            "Blink and you missed your pawn disappearing 😂",
            "That felt way too satisfying 😆"
        ],

        // Getting cut (12 lines)
        got_cut: [
            "Hey! Pure luck, admit it 😤",
            "Oh, now it's personal 😏",
            "Lucky roll... enjoy it while it lasts 🙄",
            "Seriously?! You needed that exact number 😂",
            "Okay okay, don't celebrate too early 😤",
            "Wait till I roll a 6, you're next 👀",
            "That pawn was a decoy anyway 😆",
            "Alright, gloves are off now 🔥",
            "Bold move cutting the boss. Prepare for karma 😏",
            "I practically donated that pawn to charity 🙄",
            "Oh we're playing dirty now? Cool, watch this 🔥",
            "Taking notes on who owes me a cut back 👀"
        ],

        // Ravi rolling a 6 (8 lines)
        rolled_six: [
            "Six! Watch closely now 😏",
            "Another 6, just as calculated 😆",
            "Dice respect the boss 😂",
            "Here comes trouble for you 😆",
            "Hold on to your pawns 😏",
            "Six on demand! Pure talent 😂",
            "Uh oh, somebody's sweating right now 😆",
            "Sixes follow confidence, what can I say 😏"
        ],

        // Human rolling a 6 (8 lines)
        human_rolled_six: [
            "Whoa, a 6? Who bribed the dice? 😂",
            "Enjoy your little gift from the universe 😏",
            "Nice 6... try not to waste it like usual 😆",
            "Oh great, now you're actually moving 😂",
            "Six! Careful, don't get overconfident 😏",
            "Alright, show me what you do with that 6 👀",
            "Even a broken clock hits a 6 sometimes 😂",
            "The dice felt bad for you, admit it 😆"
        ],

        // Ravi low roll 1 or 2 (10 lines)
        ravi_low_roll: [
            "A tiny roll? That's called tactical patience 😏",
            "Moving slow so the cameras can keep up 😂",
            "Hey, baby steps still beat being stuck in base 😆",
            "Clearly my dice are stretching before a big 6 😏",
            "Low roll, high IQ — watch this play out 😆",
            "Just baiting you into feeling safe 😂",
            "My pawn just wanted a scenic stroll today 😌",
            "One small step for Ravi, one giant problem for you 😏",
            "Who needs a 6 when precision wins games? 😂",
            "Saving all my big numbers for the endgame 👀"
        ],

        // Human low roll 1 or 2 (10 lines)
        human_low_roll: [
            "Oh wow, a whole step! Don't pull a muscle 😂",
            "That roll moved slower than traffic at 6 PM 😆",
            "At that speed we'll finish next Tuesday 😂",
            "Blink and you'll miss how far you moved 😆",
            "Should I call a taxi for your pawn? 😂",
            "Cute little roll! Keep trying, champ 😏",
            "My grandma rolls higher than that with her eyes closed 😆",
            "Rough dice! Almost makes me feel bad... almost 😂",
            "Tip: higher numbers get you home faster 😏",
            "Ouch, the dice just left you on read 😂"
        ],

        // Ravi deploying a pawn out of base (7 lines)
        ravi_deploy: [
            "Another legend enters the track! Fear me 😏",
            "Release the beast! Time to dominate 😂",
            "Fresh pawn on the board — nobody is safe now 😆",
            "Reinforcements have arrived, good luck stopping me 🔥",
            "VIP pawn stepping out. Roll out the red carpet 😂",
            "More pawns, more headaches for you 😏",
            "I'm building an empire out here 😆"
        ],

        // Human deploying a pawn out of base (7 lines)
        human_deploy: [
            "Ooh fresh meat on the board! Welcome 😏",
            "Look who finally moved out of base camp 😂",
            "Nice entrance — let's see how long it survives 😆",
            "Another pawn for me to send back home 👀",
            "Welcome to the danger zone, enjoy your stay 😏",
            "Bold move leaving the safety of home 😂",
            "Oh nice, a brand-new target! Thanks 😆"
        ],

        // Ravi mid-roll (3, 4, 5) talkative color commentary (10 lines)
        ravi_mid_move: [
            "Smooth as butter — pure positional art 😏",
            "Calculating 14 timelines... yep, I still win this 😂",
            "Just sliding past you like a quiet ninja 😆",
            "Every single square I touch becomes elite territory 😏",
            "Watch the footwork, nobody moves cleaner than Ravi 😂",
            "Steady pressure. That's how you break opponents 🔥",
            "Don't mind me, just casually running a masterclass 😆",
            "If Ludo had highlights, this move would be viral 😏",
            "Tick-tock! My pawns are creeping closer to glory 😂",
            "Not flashy, just dangerously smart. Take notes 😏"
        ],

        // Human mid-roll (3, 4, 5) witty commentary (8 lines)
        human_mid_move: [
            "Interesting move... definitely not the one I'd pick 😏",
            "Okay, not terrible! Still miles behind my plan 😂",
            "I see what you're doing there — nice try 👀",
            "Ooh look at you pretending to be a strategist 😆",
            "Bold choice! Let's see if it haunts you in 2 turns 😏",
            "Respectable roll. Now watch how I handle it 🔥",
            "Moving along nicely... straight toward my trap 😂",
            "Huh, you actually kept me thinking for half a second 😏"
        ],

        // Playful idle nudge when human takes a long time on their turn (8 lines)
        idle_poke: [
            "Hello? Earth to player — your turn to roll 😂",
            "Take your time, I'll just solve world peace while I wait 😆",
            "Planning a 10-move masterpiece or did you fall asleep? 😏",
            "The dice won't roll themselves, champ 😂",
            "Staring at the board won't turn a 2 into a 6 😆",
            "Waiting for you is longer than waiting in traffic 😂",
            "Already nervous about your next move? Just press Play 😏",
            "Tick-tock! Ravi doesn't get paid by the hour 😆"
        ],

        // Word-based replies to specific emoji reactions
        react_laugh: [
            "Laugh it up while you can — I'll be laughing at the finish line 😂",
            "Oh you think that's funny? Wait until I cut your lead pawn 😆",
            "Glad I'm entertaining you while I dismantle your strategy 😏",
            "Giggle all you want, the scoreboard still respects Ravi 😂",
            "Haha yeah, your last move cracked me up too 😆",
            "Save some laughs for my victory speech, it's going to be good 😏",
            "Comedy and Ludo mastery — I really do it all 😂",
            "Keep laughing, nervous laughter is my favorite sound 😆"
        ],
        react_salty: [
            "Ooh I can taste the salt through the screen 😂",
            "Don't get mad at me, take it up with the dice department 😏",
            "Deep breaths champ — losing to Ravi is completely normal 😆",
            "That face when my calculation ruins your whole plan 😂",
            "Mad? Good, means I'm playing well 😏",
            "Relax, there's always next game... where I'll win too 😆",
            "Careful, frowning ruins your luck even more 😂",
            "Aww did I ruffle your pawns? So sorry... not really 😏"
        ],
        react_fire: [
            "Oh we're bringing the heat now? I was born ready 🔥",
            "Careful playing with fire around a Ludo legend 😏",
            "Love the energy — shame it's going into second place 😂",
            "Sparks flying! Now let's see your dice back it up 😆",
            "Now THAT'S the spirit! Let's make this match legendary 🔥",
            "Big hype! Don't vanish if I cut you next turn 😏",
            "Turning up the heat? Perfect, I cook best under pressure 😂"
        ],
        react_sad: [
            "Aww don't cry, it's just Ravi being Ravi 😆",
            "Need a tissue or a tutorial on rolling sixes? 😂",
            "Every underdog story needs someone getting crushed first 😏",
            "Chin up! Maybe the dice will remember you exist next turn 😆",
            "Sad already? We haven't even reached the brutal part 😂",
            "Hey, losing to the best is practically an honor 😏"
        ],
        react_generic: [
            "Use your words, champ — Ravi speaks fluent banter 😏",
            "Sending mysterious vibes won't save your pawns 😂",
            "Ooh fancy reaction! Still doesn't change the scoreboard 😆",
            "I'll take that as a compliment for my brilliant gameplay 😏",
            "Interesting reaction — care to explain that strategy? 😂",
            "Cute reaction! Now roll before my lead gets embarrassing 😆"
        ],

        // Getting inside home goal (8 lines)
        home_goal: [
            "Home sweet home! One step closer 😆",
            "Safe and sound, try catching that 😂",
            "Smooth entry! Next one is right behind 😏",
            "Another piece in the bag 😆",
            "Locked in! Clock is ticking for you 😏",
            "VIP entry! No cuts allowed here 😂",
            "Effortless. Next pawn, line up please 😆",
            "Check the scoreboard — one more down 🔥"
        ],

        // Game start (7 lines)
        opening: [
            "Ready to lose? Let's roll 😏",
            "Try to keep up with me today 😆",
            "I've already calculated the whole match 😂",
            "Warm up those dice, you'll need luck 😆",
            "Welcome to Ravi's masterclass — sit back 😂",
            "First rule of Ludo: don't blink when I roll 😏",
            "Hope everyone brought snacks, this might be quick 😆"
        ],

        // Three sixes forfeit (6 lines)
        three_sixes: [
            "Three sixes?! Even the dice think I'm too OP 😂",
            "Penalty for being too lucky 😆",
            "Okay fine, I'll give you a free turn 🙄",
            "The board had to nerf me 😂",
            "Triple sixes? Guess I broke the luck meter 😆",
            "Too much greatness in one turn — server cooldown 😂"
        ],

        // Ravi landing safely on a star himself (6 lines)
        star_landing: [
            "Star secured. Call it smart parking 😏",
            "Untouchable! Try again next lap 😆",
            "VIP lounge booked on this star 😂",
            "Safe and plotting my next strike 👀",
            "This star belongs to Ravi now 😏",
            "Catch me if you can — oh wait, you can't 😆"
        ],

        // Multi-bot banter when Anna or Joe does something (6 lines)
        bot_banter: [
            "Ooh, spicy play there! Didn't expect that 😂",
            "Keep fighting each other, makes my win easier 😆",
            "Love watching everyone distract each other 😏",
            "Solid try, still playing for second place 😂",
            "Careful, I'm taking notes on both of you 👀",
            "Plot twist! Good thing I'm still the sharpest here 😆"
        ]
    };

    /* ---- ANNA (Cheerful, Warm, Playful, Dramatic) ---- */
    var ANNA_LINES = {
        opening: [
            "Good luck everyone! 😊",
            "Let's have a super fun game! 😄",
            "Hope the dice are friendly today ✨",
            "Yay Ludo time! Don't cut me too fast haha 😊",
            "May the luckiest roll win today! 🎲"
        ],
        cut_opponent: [
            "Hehe gotcha! 😆",
            "Oops, sorry not sorry! 😄",
            "Back home you go! 🙈",
            "Yay! First time that worked out! 😂",
            "Ooh a bonus roll! Thank you! 🎉",
            "I didn't mean to... okay maybe a little! 😆"
        ],
        got_cut: [
            "Nooo my pawn! 😭",
            "Hey! That wasn't very nice 😤",
            "Okay I'm coming right back for you! 👀",
            "My heart just dropped 😭😂",
            "Mean move! Remember that! 😤",
            "Time to start all over again... sigh 🥺"
        ],
        home_goal: [
            "Yay! Made it home! 🎉",
            "Safe at last! Phew 😊",
            "One down! Feeling good! ✨",
            "Woohoo! Little happy dance right now 😄",
            "Finally safe from all the cuts! 🎉"
        ],
        dominant_or_win: [
            "Woohoo! I did it! 🎉😆",
            "Almost there!! Fingers crossed! 😄",
            "Nobody expected me to win! 😂",
            "Surprise champion coming through! 👑",
            "Wait am I actually winning this?! 😆"
        ],
        losing_excuses: [
            "Aww so close! Good game 😊",
            "You played great! Rematch? 😄",
            "Haha you got me this time! 👏",
            "My dice were sleepy today I swear 😂",
            "Next game I'm winning for sure! ✨"
        ],
        rolled_six: [
            "Ooh a 6! Nice! 😄",
            "Yes!! Come on pawns, let's go! 🎉",
            "Finally the dice like me! 😊",
            "Rolling hot today! 🔥"
        ],
        three_sixes: [
            "Wait three sixes?! That's so unfair 😭😂",
            "Nooo my best luck turned into a penalty! 😆",
            "Classic me — too lucky for my own good 🙈"
        ],
        star_safe: [
            "Phew, safe on a star! 😊",
            "Nobody touch me, I'm on a safe spot! ✨",
            "Taking a tiny breather on this star 😄"
        ],
        position_ahead: [
            "Hey look, I'm actually in the lead! 😄",
            "Don't cut me now, I'm doing so well! 🙈",
            "Go little pawns, go! ✨"
        ],
        position_behind: [
            "I'm a little behind, send lucky vibes! 🥺",
            "Comeback mode starting... hopefully! 😄",
            "Catching up one tiny roll at a time 😊"
        ],
        position_stuck: [
            "Still stuck in base? Come join us! 😆",
            "Sending you 6 energy! ✨"
        ],
        human_aggressive: [
            "Whoa, take it easy! Why so fierce? 😂",
            "Stop hunting everyone, let's be friends! 🙈",
            "Remind me to stay on star squares around you! 😆"
        ],
        banter_at_ravi: [
            "Ravi, we get it, you love bragging 😂",
            "Shh Ravi, let the dice talk! 😆",
            "Careful Ravi, pride comes before getting cut! 😏"
        ],
        react_reply: [
            "Hehe love the energy! 😄",
            "Haha you're too funny! 😊",
            "Ooh good vibes right back at you! ✨",
            "Don't distract me, I need a 6! 😆"
        ],
        jokes: [
            "Why did the pawn sit on a star? It was feeling a bit star-struck! ✨😆",
            "My dice must think 1 is my favorite number 😂",
            "Ludo rule #1: celebrate early and immediately get cut 😆",
            "I'm not losing, I'm just giving everyone a head start! 😊",
            "Why did the board sigh? Because I kept asking for one more 6 😂",
            "My pawns love home base so much they barely leave! 🙈"
        ]
    };

    /* ---- JOE (Calm, Tactical, Dry Wit) ---- */
    var JOE_LINES = {
        opening: [
            "Let's play smart.",
            "Eyes on the board 👀",
            "Time for some tactics.",
            "Discipline beats luck over a long match.",
            "Clean board, let's see who positions best."
        ],
        cut_opponent: [
            "Calculated cut 🎯",
            "Bad spot to leave that pawn 😏",
            "Clean takedown.",
            "High-value reset. Worth it.",
            "Never leave an exposed piece inside 6 steps.",
            "Tempo shift in my favor 🎯"
        ],
        got_cut: [
            "Good move, I'll admit it.",
            "Didn't expect that roll 😤",
            "Time to regroup.",
            "Risk didn't pay off. Adjusting plan.",
            "Fair cut. Board resets.",
            "Noted. I'll return the favor."
        ],
        home_goal: [
            "Locked in safely 👍",
            "Solid progress.",
            "Right on schedule.",
            "One less target on the track.",
            "Position converted into points."
        ],
        dominant_or_win: [
            "Strategy wins the race 😎",
            "Clean finish on the Ludo board 🔥",
            "Textbook endgame execution.",
            "Patience paid off. Good match.",
            "Closing it out steadily."
        ],
        losing_excuses: [
            "Tough break, well played 👏",
            "Dice swung it at the end 😤",
            "Good match, let's run it back.",
            "Played the odds right — variance wins sometimes.",
            "Respect. You capitalized when it counted."
        ],
        rolled_six: [
            "Good timing on that 6.",
            "Opening up options now 👍",
            "Tempo boost. Let's use it wisely.",
            "Momentum shifts."
        ],
        three_sixes: [
            "Three sixes... brutal rule.",
            "Lost tempo on a freak sequence.",
            "Probability giveth, probability taketh away."
        ],
        star_safe: [
            "Solid shelter. Holding tempo.",
            "Safe square buys time.",
            "Low risk, high value."
        ],
        position_ahead: [
            "Protecting the lead is the real game now.",
            "Minimal risk from here.",
            "Staying patient ahead of the pack."
        ],
        position_behind: [
            "Behind on race points — time to apply pressure.",
            "One key cut flips the board.",
            "Patience. Long way to go."
        ],
        position_close: [
            "Even board. Every decision counts now.",
            "Tight endgame ahead — watch the odds.",
            "Dead heat. Stay sharp."
        ],
        human_aggressive: [
            "Over-chasing opens lanes elsewhere.",
            "Aggressive play carries high variance.",
            "Targeting one player leaves your back exposed."
        ],
        conservative_play: [
            "Heavy star-camping slows your race clock.",
            "Defense saves pawns, movement wins matches.",
            "Safe play works — until someone passes you."
        ],
        banter_at_ravi: [
            "Quiet, Ravi. Scoreboard does the talking.",
            "Overconfidence usually misses a 6 behind it.",
            "Less monologue, more rolling, Ravi."
        ],
        react_reply: [
            "Noted. Staying focused on the board.",
            "Strong reaction. Let's see your next roll.",
            "Fair enough. Good match energy.",
            "Reactions don't move pawns, strategy does."
        ],
        jokes: [
            "Statistics say you'll roll a 6 soon. My board disagrees.",
            "A Ludo optimist parks 1 step ahead of an enemy pawn.",
            "In chess you lose a queen. In Ludo you lose your sanity on step 50.",
            "Safe squares don't pay rent, unfortunately.",
            "Rolling 1s consistently is basically a talent at this point.",
            "The best bluff in Ludo is pretending that cut didn't hurt."
        ]
    };

    /* ============================================================
       2. CONTEXT-FREE GRAMMAR (CFG) ENGINES FOR ALL 3 BOTS
       ============================================================ */

    var RAVI_CFG = {
        REPLY_LUCK:         ['<LUCK_OPEN> <LUCK_BODY> <EMOJI_LAUGH>', '<LUCK_BODY> <CHALLENGE> <EMOJI_SMUG>'],
        REPLY_CHEAT:        ['<CHEAT_OPEN> <CHEAT_BODY> <EMOJI_LAUGH>', '<CHEAT_OPEN> <FLEX> <EMOJI_SMUG>'],
        REPLY_AGGRESSIVE:   ['<AGG_OPEN> <AGG_BODY> <EMOJI_LAUGH>', '<STRAT_OPEN> <AGG_BODY> <EMOJI_SMUG>'],
        REPLY_STRATEGY:     ['<STRAT_OPEN> <STRAT_BODY> <EMOJI_SMUG>', '<STRAT_OPEN> <FLEX> <EMOJI_LAUGH>'],
        REPLY_CAMPING:      ['<CAMP_OPEN> <CAMP_BODY> <EMOJI_LAUGH>', '<CAMP_BODY> <CHALLENGE> <EMOJI_SMUG>'],
        REPLY_SCARED:       ['<SCARED_OPEN> <FLEX> <EMOJI_LAUGH>', '<SCARED_OPEN> <JAB> <EMOJI_SMUG>'],
        REPLY_TAUNT:        ['<TAUNT_OPEN> <FLEX> <EMOJI_LAUGH>', '<TAUNT_OPEN> <JAB> <EMOJI_SMUG>', '<FLEX> <CHALLENGE> <EMOJI_LAUGH>'],
        REPLY_INSULT:       ['<INSULT_OPEN> <INSULT_BODY> <EMOJI_LAUGH>', '<INSULT_OPEN> <FLEX> <EMOJI_SMUG>'],
        REPLY_SAD:          ['<SAD_OPEN> <SAD_BODY> <EMOJI_SMUG>', '<SAD_OPEN> <CHALLENGE> <EMOJI_LAUGH>'],
        REPLY_PRAISE:       ['<PRAISE_OPEN> <PRAISE_TAIL> <EMOJI_SMUG>', '<PRAISE_OPEN> <FLEX> <EMOJI_LAUGH>'],
        REPLY_THINKING:     ['<THINK_OPEN> <THINK_BODY> <EMOJI_SMUG>'],
        REPLY_REMATCH:      ['<REMATCH_OPEN> <REMATCH_BODY> <EMOJI_LAUGH>'],
        REPLY_GREET:        ['<GREET_OPEN> <CHALLENGE> <EMOJI_SMUG>', '<GREET_OPEN> <FLEX> <EMOJI_LAUGH>'],
        REPLY_BYE:          ['<BYE_OPEN> <BYE_TAIL> <EMOJI_SMUG>'],
        REPLY_GG:           ['<GG_OPEN> <GG_TAIL> <EMOJI_SMUG>'],
        REPLY_LAUGH:        ['<LAUGH_OPEN> <JAB> <EMOJI_LAUGH>', '<LAUGH_OPEN> <FLEX> <EMOJI_SMUG>'],
        REPLY_JOKE_INTRO:   ['<JOKE_PRE>'],
        REPLY_GENERIC:      ['<GEN_OPEN> <JAB> <EMOJI_LAUGH>', '<GEN_OPEN> <CHALLENGE> <EMOJI_SMUG>', '<FLEX> — <CHALLENGE> <EMOJI_LAUGH>', '<GEN_OPEN> <FLEX> <EMOJI_SMUG>'],

        LUCK_OPEN:    ['Luck?!', 'Haha luck?', 'Keep telling yourself that,', 'Oh please,', 'Classic excuse —'],
        LUCK_BODY:    ['that is pure calculation', 'skill just looks like luck to you', 'I read the odds better than you', 'my math is miles ahead'],
        CHEAT_OPEN:   ['Rigged? Seriously?', 'Cheating?! Bold accusation,', 'Blaming the code now?', 'Oh sure, the dice hate only you —'],
        CHEAT_BODY:   ['the dice are fair, your timing just is not', 'accept the Ludo lesson peacefully', 'zero hacks, 100% Ravi brainpower', 'I only cheat gravity by being this ahead'],
        AGG_OPEN:     ['Going all-out attack?', 'Still playing aggressive?', 'Trying to bully the board?', 'All claws out, huh?'],
        AGG_BODY:     ['using an aggressive strategy will not take you to a win', 'wild chasing only gets your own pawns cut', 'patience beats reckless hunting every time', 'I dodge traps like that in my sleep'],
        STRAT_OPEN:   ['I can see through your tricks,', 'Nice plan, but', 'I already read your setup,', 'Clever try, except'],
        STRAT_BODY:   ['smart positioning beats panic moves', 'safe timing wins Ludo, not random chasing', 'I am already two turns ahead of you', 'your next move is completely predictable'],
        CAMP_OPEN:    ['Oh, calling out safe squares?', 'Star camping talk?', 'Funny you mention hiding —'],
        CAMP_BODY:    ['hiding on stars delays the inevitable', 'I move smart, you just stall', 'safe squares are shelters, not finish lines', 'step off that star and test your luck'],
        SCARED_OPEN:  ['Who, me? Never!', 'Called smart defense, not fear —', 'Check the scoreboard first,', 'Scared? Please,'],
        TAUNT_OPEN:   ['Big words!', 'Talk is cheap,', 'Bold of you to say that,', 'Haha cute,', 'Love the confidence, too bad'],
        INSULT_OPEN:  ['Ouch, my feelings — wait, nope.', 'Keyboard warrior mode?', 'Creative roast, sadly', 'If insults rolled sixes you would win, except'],
        INSULT_BODY:  ['your pawns still play worse than your trash talk', 'I am living rent-free in your head', 'focus on rolling above a 2 first', 'the scoreboard already answered that for me'],
        SAD_OPEN:     ['Aww, rough rolls?', 'Need a tissue for that turn?', 'Relax,', 'Tough break —'],
        SAD_BODY:     ['I will try to beat you gently next time', 'every champion needs a warmup opponent', 'even I roll 1s... okay, rarely', 'do not give up before my victory speech'],
        PRAISE_OPEN:  ['Finally someone admits it!', 'Took you long enough —', 'Correct! Keep the compliments coming,', 'Music to my ears —'],
        PRAISE_TAIL:  ['autographs after the match', 'Ravi appreciates loyal fans', 'still not going easy on you though'],
        THINK_OPEN:   ['Slow? That is called genius at work —', 'Patience! Computing 4 moves deep', 'Good moves take brainpower —'],
        THINK_BODY:   ['unlike just slapping the Play button', 'watch what happens after I finish thinking', 'you will see why in two seconds'],
        REMATCH_OPEN: ['Rematch? Bring it!', 'Already begging for round two?', 'Oh I love free wins —'],
        REMATCH_BODY: ['same result, different dice', 'hope you practiced rolling sixes', 'let me beat you all over again'],
        GREET_OPEN:   ['Hey!', 'Welcome to my board!', 'Glad you showed up,', 'Yo, ready for a Ludo lesson?'],
        BYE_OPEN:     ['Running already?', 'Leaving so soon?', 'Smart escape —'],
        BYE_TAIL:     ['I will keep the crown warm for next time', 'come back when you unlock better dice', 'good call protecting your pride'],
        GG_OPEN:      ['Good game?', 'Respect,', 'Nice try,'],
        GG_TAIL:      ['wait till I take the next one', 'still think I am the boss here', 'rematch whenever you dare'],
        LAUGH_OPEN:   ['Laugh it up,', 'Enjoy the giggle,', 'Oh that is funny?'],
        JOKE_PRE:     ['Alright, sit down for this one —', 'Ask and you shall receive —', 'Free comedy plus free Ludo lesson:', 'Here is a fresh one:'],
        GEN_OPEN:     ['Less chatting,', 'Focus on your dice,', 'Save your breath,', 'Cute message, now', 'Oh keep talking,'],
        JAB:          ['your pawns are still nervous on the track', 'watch your back on the next turn', 'you cannot defeat me', 'your pieces are practically standing still', 'one roll and you are back home'],
        FLEX:         ['I am the leader here', 'Ravi runs this match', 'I am 4 steps ahead in my head', 'nobody beats my calculation', 'victory is already booked'],
        CHALLENGE:    ['show me a real move', 'try cutting me if you can', 'roll and pray', 'catch up first'],
        EMOJI_LAUGH:  ['😆', '😂', '🤣', '😆😂'],
        EMOJI_SMUG:   ['😏', '😎', '😆', '🔥']
    };

    var ANNA_CFG = {
        REPLY_GREET:      ['<A_HI> <A_VIBE> <A_EMOJI>', '<A_HI> let us have fun <A_EMOJI>'],
        REPLY_LUCK:       ['<A_OPEN> maybe a tiny bit lucky <A_EMOJI>', 'Haha I wish I had infinite sixes <A_EMOJI>'],
        REPLY_TAUNT:      ['<A_OPEN> <A_TEASE> <A_EMOJI>'],
        REPLY_SAD:        ['Aww do not be sad, <A_CHEER> <A_EMOJI>'],
        REPLY_PRAISE:     ['Aww thank you!! <A_CHEER> <A_EMOJI>'],
        REPLY_GG:         ['GG!! <A_CHEER> <A_EMOJI>'],
        REPLY_GENERIC:    ['<A_OPEN> <A_BODY> <A_EMOJI>'],

        A_HI:    ['Hii!', 'Hey there!', 'Hello!!'],
        A_OPEN:  ['Hehe,', 'Ooh,', 'Haha!', 'Watch out,'],
        A_VIBE:  ['good vibes only today', 'let us enjoy the match', 'may the dice be nice'],
        A_TEASE: ['do not underestimate me', 'my pawns are sneaking ahead', 'you just jinxed your next roll'],
        A_CHEER: ['your comeback starts right now', 'that was super fun to play', 'you are doing great'],
        A_BODY:  ['I might surprise you', 'my dice are warming up', 'let us see who wins', 'please do not cut me'],
        A_EMOJI: ['😆', '😊', '😄', '🙈', '✨']
    };

    var JOE_CFG = {
        REPLY_GREET:      ['Hey. <J_READY> <J_EMOJI>'],
        REPLY_LUCK:       ['Variance happens. <J_BODY> <J_EMOJI>'],
        REPLY_STRATEGY:   ['<J_OPEN> <J_STRAT> <J_EMOJI>'],
        REPLY_AGGRESSIVE: ['Careful — <J_AGG> <J_EMOJI>'],
        REPLY_SCARED:     ['Not scared, just playing the odds. <J_STRAT> <J_EMOJI>'],
        REPLY_TAUNT:      ['<J_OPEN> <J_BODY> <J_EMOJI>'],
        REPLY_GG:         ['Well played. <J_READY> <J_EMOJI>'],
        REPLY_GENERIC:    ['<J_OPEN> <J_BODY> <J_EMOJI>'],

        J_OPEN:  ['Interesting.', 'Careful now,', 'Stay sharp,', 'Fair point,'],
        J_READY: ['Focus on the board.', 'Good luck.', 'Let the moves talk.'],
        J_STRAT: ['safe timing wins more than risky chases', 'positioning decides the endgame', 'protecting leaders comes first'],
        J_AGG:   ['chasing too hard leaves your own pawns open', 'high-aggression lines cut both ways'],
        J_BODY:  ['the board tells the real story', 'one bad roll changes everything', 'position matters more than talk', 'let the moves do the talking'],
        J_EMOJI: ['😏', '🎯', '👀', '😎']
    };

    var SARCASTIC_SALTY_PREFIX = [
        "Whoa, deep breaths — ",
        "Typing through the salt? ",
        "All caps will not unlock a 6 — ",
        "Calm down champ, "
    ];

    var TYPO_ROAST_TEMPLATES = [
        " (Also, '{w}'? The keyboard panicked too 😂)",
        " (Smooth spelling on '{w}' 😆)",
        " (I decoded '{w}' — try typing slower 😏)"
    ];

    function expandCFG(grammar, symbol, depth) {
        if ((depth || 0) > 6) return '';
        var rules = grammar[symbol];
        if (!rules) return symbol;
        var chosen = rules[Math.floor(Math.random() * rules.length)];
        return chosen.replace(/<([A-Z0-9_]+)>/g, function(_, token) {
            return expandCFG(grammar, token, (depth || 0) + 1);
        }).replace(/\s+/g, ' ').trim();
    }

    /* ============================================================
       3. GAME-CONTEXT VOCABULARY, SPELL-CHECKER & NLP TONE ANALYZER
       ============================================================ */

    var GAME_VOCAB = {
        luck: 'luck', lucky: 'luck', luckiest: 'luck', unluck: 'luck', unlucky: 'luck',
        fortune: 'luck', fluke: 'luck', random: 'luck', miracle: 'luck', destiny: 'luck',

        rigged: 'cheat', cheat: 'cheat', cheating: 'cheat', cheater: 'cheat', hack: 'cheat',
        hacking: 'cheat', hacker: 'cheat', unfair: 'cheat', script: 'cheat', scripted: 'cheat',
        fixed: 'cheat', biased: 'cheat', fake: 'cheat', scam: 'cheat', bug: 'cheat',
        broken: 'cheat', glitch: 'cheat',

        aggressive: 'aggressive', aggression: 'aggressive', attack: 'aggressive', attacking: 'aggressive',
        hunt: 'aggressive', hunting: 'aggressive', chase: 'aggressive', chasing: 'aggressive',
        capture: 'aggressive', cut: 'aggressive', cutting: 'aggressive', destroy: 'aggressive',
        crush: 'aggressive', smash: 'aggressive', kill: 'aggressive', ruthless: 'aggressive',
        fierce: 'aggressive', bully: 'aggressive', revenge: 'aggressive', target: 'aggressive',

        strategy: 'strategy', strategic: 'strategy', tactic: 'strategy', tactics: 'strategy',
        tactical: 'strategy', trick: 'strategy', tricks: 'strategy', trap: 'strategy',
        trapped: 'strategy', plan: 'strategy', planning: 'strategy', setup: 'strategy',
        smart: 'strategy', clever: 'strategy', genius: 'strategy', brain: 'strategy',
        calculate: 'strategy', calculated: 'strategy', logic: 'strategy', skill: 'strategy',
        mind: 'strategy', mastermind: 'strategy', outsmart: 'strategy',

        camp: 'camping', camping: 'camping', camper: 'camping', hide: 'camping',
        hiding: 'camping', safe: 'camping', defensive: 'camping', defense: 'camping',
        conservative: 'camping', boring: 'camping', shelter: 'camping', stall: 'camping',
        stalling: 'camping', passive: 'camping',

        scared: 'scared', afraid: 'scared', fear: 'scared', coward: 'scared',
        chicken: 'scared', nervous: 'scared', panic: 'scared', running: 'scared',
        shy: 'scared', terrified: 'scared',

        win: 'taunt', winning: 'taunt', winner: 'taunt', beat: 'taunt',
        defeat: 'taunt', easy: 'taunt', unstoppable: 'taunt', champion: 'taunt',
        king: 'taunt', boss: 'taunt', leader: 'taunt', leading: 'taunt',
        watch: 'taunt', dominate: 'taunt', crown: 'taunt', flex: 'taunt',
        pro: 'taunt', master: 'taunt',

        noob: 'insult', loser: 'insult', dumb: 'insult', stupid: 'insult',
        idiot: 'insult', trash: 'insult', bad: 'insult', worst: 'insult',
        terrible: 'insult', awful: 'insult', weak: 'insult', pathetic: 'insult',
        clown: 'insult', amateur: 'insult', cringe: 'insult', ugly: 'insult',
        annoying: 'insult', shut: 'insult', silence: 'insult', quiet: 'insult',
        overconfident: 'insult', arrogant: 'insult', cocky: 'insult', brag: 'insult',
        bragging: 'insult',

        sad: 'sad', cry: 'sad', crying: 'sad', tears: 'sad',
        hate: 'sad', mad: 'sad', angry: 'sad', salty: 'sad',
        annoyed: 'sad', frustrated: 'sad', rage: 'sad', hopeless: 'sad',
        stuck: 'sad', cursed: 'sad', painful: 'sad', sorry: 'sad', oof: 'sad',

        nice: 'praise', awesome: 'praise', cool: 'praise', great: 'praise',
        amazing: 'praise', respect: 'praise', impressive: 'praise', brilliant: 'praise',
        good: 'praise', well: 'praise', played: 'praise', sweet: 'praise',
        love: 'praise', legend: 'praise', goat: 'praise', fair: 'praise',

        slow: 'thinking', thinking: 'thinking', think: 'thinking', lag: 'thinking',
        lagging: 'thinking', loading: 'thinking', hurry: 'thinking', faster: 'thinking',
        wait: 'thinking', forever: 'thinking', sleeping: 'thinking',

        joke: 'joke', jokes: 'joke', funny: 'joke', comedy: 'joke',
        humor: 'joke', laugh: 'joke', entertain: 'joke', meme: 'joke',
        bored: 'joke', roast: 'joke',

        haha: 'laugh', hehe: 'laugh', lol: 'laugh', lmao: 'laugh',
        rofl: 'laugh', funniest: 'laugh', hilarious: 'laugh',

        rematch: 'rematch', again: 'rematch', round: 'rematch',

        hello: 'greet', hey: 'greet', welcome: 'greet', morning: 'greet',
        evening: 'greet', namaste: 'greet', greetings: 'greet',
        bye: 'bye', goodbye: 'bye', leaving: 'bye', quit: 'bye',
        exit: 'bye', later: 'bye', night: 'bye',

        ludo: 'game', dice: 'game', die: 'game', roll: 'game', rolling: 'game',
        pawn: 'game', pawns: 'game', piece: 'game', pieces: 'game', star: 'game',
        stars: 'game', base: 'game', home: 'game', board: 'game', square: 'game',
        turn: 'game', score: 'game', scoreboard: 'game', lead: 'game',
        six: 'game', sixes: 'game', bot: 'game', bots: 'game', player: 'game',
        game: 'game', match: 'game', move: 'game', moves: 'game',

        ravi: 'name', anna: 'name', joe: 'name'
    };

    var ALIAS_MAP = {
        u: 'you', ur: 'your', r: 'are', y: 'why', k: 'ok', ok: 'ok',
        ez: 'easy', ezy: 'easy', op: 'unstoppable', rng: 'luck',
        luk: 'luck', luky: 'lucky', luki: 'lucky', unluky: 'unlucky',
        hax: 'cheat', hak: 'cheat', hkr: 'hacker', cht: 'cheat',
        chtr: 'cheater', rigd: 'rigged', cheter: 'cheater', cheting: 'cheating',
        nub: 'noob', n00b: 'noob', looser: 'loser',
        loosing: 'losing', winnin: 'winning', winn: 'win', winng: 'winning',
        jok: 'joke', jke: 'joke', jk: 'joke', jokz: 'jokes',
        funy: 'funny', roflmao: 'rofl', lmfao: 'lmao',
        pls: 'please', plz: 'please', thx: 'thanks', ty: 'thanks',
        gg: 'gg', wp: 'wp', gl: 'luck', hf: 'fun', gm: 'morning', gn: 'night',
        cya: 'bye', brb: 'wait', tbh: 'honestly', ngl: 'honestly',
        im: 'i', ive: 'i', youre: 'you', dont: 'not', cant: 'not',
        wont: 'not', isnt: 'not', arent: 'not', aint: 'not',
        didnt: 'not', wasnt: 'not', never: 'not', stop: 'stop',
        srry: 'sorry', sry: 'sorry', thnk: 'think', thnking: 'thinking',
        scard: 'scared', afrd: 'afraid', kamp: 'camp', kamper: 'camper',
        trik: 'trick', triks: 'tricks', trp: 'trap', strat: 'strategy',
        stratgy: 'strategy', agresiv: 'aggressive', agressiv: 'aggressive',
        attak: 'attack', atak: 'attack', chas: 'chase', chasin: 'chasing',
        kut: 'cut', kuting: 'cutting', dik: 'dice', dce: 'dice',
        hi: 'hello', hlo: 'hello', hiii: 'hello', yo: 'hey', sup: 'hey',
        rvi: 'ravi', rvy: 'ravi', ravii: 'ravi', ana: 'anna', jo: 'joe',
        smh: 'salty', bruh: 'bro', m8: 'mate', stfu: 'shut',
        pown: 'pawn', powns: 'pawns', gotcha: 'cut', ftw: 'win'
    };

    var STOP_WORDS = {
        the: 1, and: 1, for: 1, that: 1, this: 1, with: 1, from: 1, have: 1,
        your: 1, you: 1, are: 1, was: 1, were: 1, been: 1, will: 1, would: 1,
        could: 1, should: 1, about: 1, just: 1, only: 1, very: 1, really: 1,
        like: 1, know: 1, want: 1, need: 1, make: 1, give: 1, take: 1, look: 1,
        them: 1, they: 1, then: 1, than: 1, when: 1, where: 1, what: 1, which: 1,
        who: 1, whom: 1, how: 1, why: 1, here: 1, there: 1, some: 1, more: 1,
        most: 1, much: 1, many: 1, still: 1, even: 1, back: 1, into: 1, over: 1,
        under: 1, after: 1, before: 1, again: 1, always: 1, every: 1, right: 1,
        left: 1, time: 1, keep: 1, going: 1, come: 1, tell: 1, please: 1,
        okay: 1, yeah: 1, nope: 1, sure: 1, true: 1, false: 1, mine: 1,
        ours: 1, theirs: 1, doing: 1, done: 1, play: 1, playing: 1, got: 1,
        get: 1, getting: 1, let: 1, lets: 1, also: 1, too: 1, now: 1, today: 1,
        next: 1, last: 1, first: 1, second: 1, third: 1, all: 1, one: 1, two: 1,
        three: 1, four: 1, five: 1, can: 1, may: 1, must: 1, did: 1, does: 1,
        its: 1, our: 1, his: 1, her: 1, she: 1, him: 1, out: 1, off: 1, down: 1,
        up: 1, in: 1, on: 1, at: 1, to: 1, of: 1, as: 1, is: 1, be: 1, by: 1,
        or: 1, if: 1, so: 1, no: 1, not: 1, yes: 1, yep: 1, nah: 1, bro: 1,
        mate: 1, dude: 1, guy: 1, guys: 1, friend: 1, honestly: 1, actually: 1
    };

    var VOCAB_KEYS = Object.keys(GAME_VOCAB);

    function damerauLevenshtein(a, b) {
        var alen = a.length;
        var blen = b.length;
        if (alen === 0) return blen;
        if (blen === 0) return alen;
        if (Math.abs(alen - blen) > 2) return 99;

        var dp = [];
        var i, j, cost;
        for (i = 0; i <= alen; i++) dp[i] = [i];
        for (j = 0; j <= blen; j++) dp[0][j] = j;

        for (i = 1; i <= alen; i++) {
            for (j = 1; j <= blen; j++) {
                cost = (a.charAt(i - 1) === b.charAt(j - 1)) ? 0 : 1;
                var val = Math.min(
                    dp[i - 1][j] + 1,
                    dp[i][j - 1] + 1,
                    dp[i - 1][j - 1] + cost
                );
                if (i > 1 && j > 1 &&
                    a.charAt(i - 1) === b.charAt(j - 2) &&
                    a.charAt(i - 2) === b.charAt(j - 1)) {
                    val = Math.min(val, dp[i - 2][j - 2] + cost);
                }
                dp[i][j] = val;
            }
        }
        return dp[alen][blen];
    }

    function collapseRepeats(word, maxRun) {
        var re = new RegExp('(.)\\1{' + maxRun + ',}', 'g');
        var rep = maxRun === 1 ? '$1' : '$1$1';
        return word.replace(re, rep);
    }

    function spellCheckToken(rawTok) {
        var tok = rawTok.toLowerCase();
        if (/^(ha){2,}h?$/.test(tok)) return { word: 'haha', raw: rawTok, corrected: false };
        if (/^(he){2,}h?$/.test(tok)) return { word: 'hehe', raw: rawTok, corrected: false };

        var tok2 = collapseRepeats(tok, 2);
        var tok1 = collapseRepeats(tok, 1);

        if (hasOwn(GAME_VOCAB, tok)) return { word: tok, raw: rawTok, corrected: false };
        if (hasOwn(ALIAS_MAP, tok)) return { word: ALIAS_MAP[tok], raw: rawTok, corrected: false };
        if (hasOwn(GAME_VOCAB, tok2)) return { word: tok2, raw: rawTok, corrected: false };
        if (hasOwn(ALIAS_MAP, tok2)) return { word: ALIAS_MAP[tok2], raw: rawTok, corrected: false };
        if (hasOwn(GAME_VOCAB, tok1)) return { word: tok1, raw: rawTok, corrected: false };
        if (hasOwn(ALIAS_MAP, tok1)) return { word: ALIAS_MAP[tok1], raw: rawTok, corrected: false };

        if (hasOwn(STOP_WORDS, tok2) || hasOwn(STOP_WORDS, tok1) || tok2.length <= 3) {
            return { word: tok2, raw: rawTok, corrected: false };
        }

        var maxDist = (tok2.length <= 5) ? 1 : 2;
        var bestWord = null;
        var bestDist = maxDist + 1;

        for (var i = 0; i < VOCAB_KEYS.length; i++) {
            var cand = VOCAB_KEYS[i];
            if (cand.length <= 2) continue;
            var d = Math.min(damerauLevenshtein(tok2, cand), damerauLevenshtein(tok1, cand));
            if (d < bestDist || (d === bestDist && tok2.charAt(0) === cand.charAt(0))) {
                if (d <= maxDist) {
                    if (d === 2 && tok2.charAt(0) !== cand.charAt(0) && tok1.charAt(0) !== cand.charAt(0)) {
                        continue;
                    }
                    bestDist = d;
                    bestWord = cand;
                }
            }
        }

        if (bestWord && bestWord !== tok2) {
            return { word: bestWord, raw: rawTok, corrected: true };
        }
        return { word: tok2, raw: rawTok, corrected: false };
    }

    function analyzeMessage(rawText) {
        var text = (rawText || '').trim();
        var lettersOnly = text.replace(/[^a-zA-Z]/g, '');
        var upperCount = text.replace(/[^A-Z]/g, '').length;
        var isShouting = lettersOnly.length >= 5 && (upperCount / lettersOnly.length) >= 0.65;
        var hasExclaim = /!/.test(text);
        var hasQuestion = /\?/.test(text);

        var emojiScores = {
            laugh: (text.match(/[😂😆🤣😁]/g) || []).length,
            salty: (text.match(/[😤😡🤬🙄😒😠]/g) || []).length,
            cocky: (text.match(/[🔥😏😎👑💪]/g) || []).length,
            sad:   (text.match(/[😭😢🥺😞😔]/g) || []).length,
            respect: (text.match(/[👏🙌❤👍🤝]/g) || []).length
        };

        var rawTokens = text.toLowerCase().replace(/[^a-z0-9\s']/g, ' ').split(/\s+/).filter(Boolean);
        var tokens = [];
        var corrections = [];
        var catScores = {};
        var mentionedBot = null;

        for (var i = 0; i < rawTokens.length; i++) {
            var cleanRaw = rawTokens[i].replace(/^'+|'+$/g, '');
            if (!cleanRaw) continue;
            var res = spellCheckToken(cleanRaw);
            var tIdx = tokens.length;
            tokens.push(res.word);

            if (res.corrected && cleanRaw.length >= 4 && corrections.length < 2) {
                corrections.push({ raw: cleanRaw, fixed: res.word });
            }

            if (res.word === 'ravi' || res.word === 'anna' || res.word === 'joe') {
                mentionedBot = res.word;
            }

            if (hasOwn(GAME_VOCAB, res.word)) {
                var cat = GAME_VOCAB[res.word];
                if (cat !== 'game' && cat !== 'name') {
                    var prev1 = tokens[tIdx - 1] || '';
                    var prev2 = tokens[tIdx - 2] || '';
                    var negated = (prev1 === 'not' || prev2 === 'not');

                    if (negated && cat === 'insult' && res.word === 'bad') {
                        catScores.praise = (catScores.praise || 0) + 2.5;
                    } else if (negated && cat === 'scared') {
                        catScores.taunt = (catScores.taunt || 0) + 1.5;
                    } else if (negated && cat === 'taunt' && (res.word === 'win' || res.word === 'beat')) {
                        catScores.taunt = (catScores.taunt || 0) + 2.0;
                    } else if (negated && cat === 'praise') {
                        catScores.insult = (catScores.insult || 0) + 1.6;
                    } else if (negated && cat === 'luck') {
                        catScores.strategy = (catScores.strategy || 0) + 1.4;
                    } else {
                        catScores[cat] = (catScores[cat] || 0) + 1.5;
                    }
                }
            }
        }

        var normalized = tokens.join(' ');

        var phrasePatterns = [
            { re: /\b(who|whos)\s+(is\s+)?(winning|leading|ahead|losing)\b|\b(score|scoreboard|standings)\b/, cat: 'question_win', w: 4.0 },
            { re: /\b(tell|give|say|drop|crack)\b.*\bjoke(s)?\b|\bmake me laugh\b/, cat: 'joke', w: 4.5 },
            { re: /\b(good game|well played|gg|wp)\b/, cat: 'gg', w: 3.8 },
            { re: /\b(not bad|nice move|well done|good move|respect)\b/, cat: 'praise', w: 3.2 },
            { re: /\b(you (can|cant|cannot|not)\s+(beat|win|defeat)|i will (win|beat|crush))\b/, cat: 'taunt', w: 3.2 },
            { re: /\b(play again|one more|rematch|run it back)\b/, cat: 'rematch', w: 3.5 },
            { re: /\b(why (are )?you (so )?slow|take forever|hurry up)\b/, cat: 'thinking', w: 3.2 },
            { re: /\b(aggressive|attacking|hunting|chasing)\s+(strategy|play|style|moves)?\b/, cat: 'aggressive', w: 2.8 },
            { re: /\b(see through|nice try|your tricks|stop camping|star camp)\b/, cat: 'strategy', w: 2.6 },
            { re: /\b(i am|im)\s+(bored|sad|crying|stuck)\b/, cat: 'sad', w: 2.6 },
            { re: /\b(i am|im)\s+(winning|leading|boss|king|unstoppable)\b/, cat: 'taunt', w: 3.2 }
        ];

        for (var p = 0; p < phrasePatterns.length; p++) {
            if (phrasePatterns[p].re.test(normalized)) {
                var pCat = phrasePatterns[p].cat;
                catScores[pCat] = (catScores[pCat] || 0) + phrasePatterns[p].w;
            }
        }

        if (emojiScores.laugh > 0 && !hasOwn(catScores, 'joke')) {
            catScores.laugh = (catScores.laugh || 0) + emojiScores.laugh * 1.1;
        }
        if (emojiScores.salty > 0) {
            catScores.sad = (catScores.sad || 0) + emojiScores.salty * 0.9;
        }
        if (emojiScores.respect > 0) {
            catScores.praise = (catScores.praise || 0) + emojiScores.respect * 1.0;
        }
        if (emojiScores.cocky > 0) {
            catScores.taunt = (catScores.taunt || 0) + emojiScores.cocky * 0.9;
        }

        var INTENT_MAP = {
            question_win: 'REPLY_QUESTION_WIN',
            joke: 'REPLY_JOKE',
            cheat: 'REPLY_CHEAT',
            luck: 'REPLY_LUCK',
            aggressive: 'REPLY_AGGRESSIVE',
            strategy: 'REPLY_STRATEGY',
            camping: 'REPLY_CAMPING',
            scared: 'REPLY_SCARED',
            insult: 'REPLY_INSULT',
            taunt: 'REPLY_TAUNT',
            sad: 'REPLY_SAD',
            praise: 'REPLY_PRAISE',
            thinking: 'REPLY_THINKING',
            rematch: 'REPLY_REMATCH',
            gg: 'REPLY_GG',
            greet: 'REPLY_GREET',
            bye: 'REPLY_BYE',
            laugh: 'REPLY_LAUGH'
        };

        var topCat = null;
        var topScore = 0;
        var catKeys = Object.keys(catScores);
        for (var k = 0; k < catKeys.length; k++) {
            var ck = catKeys[k];
            if (catScores[ck] > topScore) {
                topScore = catScores[ck];
                topCat = ck;
            }
        }

        var tone = 'neutral';
        if (isShouting || emojiScores.salty >= 1 || topCat === 'cheat') {
            tone = 'angry_salty';
        } else if (topCat === 'insult' || (topCat === 'taunt' && hasExclaim)) {
            tone = 'cocky_sarcastic';
        } else if (topCat === 'sad' || emojiScores.sad >= 1) {
            tone = 'whiny_defeated';
        } else if (topCat === 'praise' || topCat === 'gg' || topCat === 'greet') {
            tone = 'playful_friendly';
        } else if (emojiScores.laugh >= 1 || topCat === 'laugh') {
            tone = 'mocking_laugh';
        } else if (hasQuestion) {
            tone = 'curious';
        }

        return {
            raw: text,
            normalized: normalized,
            tokens: tokens,
            corrections: corrections,
            intent: topCat ? (INTENT_MAP[topCat] || 'REPLY_GENERIC') : 'REPLY_GENERIC',
            tone: tone,
            isShouting: isShouting,
            mentionedBot: mentionedBot,
            emojiScores: emojiScores,
            topScore: topScore
        };
    }

    /* ============================================================
       4. LIVE BOARD SNAPSHOT & TALKATIVE SITUATION ANALYZER
       ============================================================ */

    function getColorProgressSnapshot(color) {
        if (typeof getPawnsForColor !== 'function' || typeof pieceStepProgress === 'undefined') {
            return { sum: 0, finished: 0, inBase: 4, safeStars: 0, outerLoops: [], raceScore: 0 };
        }
        var pawns = getPawnsForColor(color);
        var homePawns = getHomePawns(color);
        var sum = 0;
        var finished = 0;
        var safeStars = 0;
        var outerLoops = [];

        pawns.forEach(function(p) {
            if (homePawns.indexOf(p) !== -1) return;
            var prog = pieceStepProgress.get(p);
            if (prog === undefined) prog = 0;
            sum += prog;
            if (prog === 56) {
                finished++;
            } else if (prog < 51) {
                var loop = getLoopIndex(color, prog);
                if (loop !== null) {
                    var safe = isSafeTrackIndex(loop);
                    if (safe) safeStars++;
                    outerLoops.push({ prog: prog, loop: loop, safe: safe });
                }
            }
        });

        return {
            sum: sum,
            finished: finished,
            inBase: homePawns.length,
            safeStars: safeStars,
            outerLoops: outerLoops,
            raceScore: sum + finished * 20
        };
    }

    function getStandings() {
        var seats = global.activePlayers || ['yellow', 'blue'];
        var list = seats.map(function(c) {
            var snap = getColorProgressSnapshot(c);
            return { color: c, snap: snap, score: snap.raceScore };
        });
        list.sort(function(a, b) { return b.score - a.score; });
        return list;
    }

    function getSeatDisplayName(color) {
        var roles = global.playerRoles || {};
        var r = roles[color];
        if (r === 'ravi') return 'Ravi';
        if (r === 'anna') return 'Anna';
        if (r === 'joe') return 'Joe';
        if (color === 'yellow' && global.gameMode !== 'pvp') return 'You';
        return color.charAt(0).toUpperCase() + color.slice(1);
    }

    function findSeatByPersona(persona) {
        var seats = global.activePlayers || ['yellow', 'blue'];
        var roles = global.playerRoles || {};
        for (var i = 0; i < seats.length; i++) {
            if (roles[seats[i]] === persona) return seats[i];
        }
        return null;
    }

    function buildDynamicScoreboardReply(responderColor) {
        var standings = getStandings();
        var top = standings[0];
        var second = standings[1];
        var gap = top && second ? (top.score - second.score) : 0;
        var leaderName = top ? getSeatDisplayName(top.color) : 'Nobody';

        if (gap <= 10 && top && top.score >= 25) {
            return "Dead heat right now — barely " + gap + " steps separating the top! Don't blink 😏";
        }
        if (top && top.color === responderColor) {
            return "Check the board: I am the leader by " + gap + " steps! You can't defeat me 😆😂";
        }
        if (leaderName === 'You') {
            return "You're up by " + gap + " steps... enjoy it while my comeback loads 🙄🔥";
        }
        return leaderName + " is ahead by " + gap + " steps right now — temporary mistake, obviously 😏";
    }

    function evaluateBoardComment(actorColor, moveInfo) {
        var roles = global.playerRoles || {};
        var raviSeat = findSeatByPersona('ravi');
        var annaSeat = findSeatByPersona('anna');
        var joeSeat = findSeatByPersona('joe');
        var humanColor = 'yellow';
        var humanSnap = getColorProgressSnapshot(humanColor);
        var raviSnap = raviSeat ? getColorProgressSnapshot(raviSeat) : null;
        var dice = moveInfo.dice || 0;

        if (actorColor === humanColor) {
            if (humanSnap.inBase === 4 && !moveInfo.moved) styleStats.humanStuckTurns++;
            else styleStats.humanStuckTurns = 0;

            if (moveInfo.moved && moveInfo.landedOnSafe) styleStats.humanSafeLandings++;

            if (raviSnap) {
                var chasingRavi = false;
                for (var h = 0; h < humanSnap.outerLoops.length; h++) {
                    for (var r = 0; r < raviSnap.outerLoops.length; r++) {
                        if (raviSnap.outerLoops[r].safe) continue;
                        var distBehind = (raviSnap.outerLoops[r].loop - humanSnap.outerLoops[h].loop + 52) % 52;
                        if (distBehind >= 1 && distBehind <= 6) {
                            chasingRavi = true;
                            break;
                        }
                    }
                    if (chasingRavi) break;
                }
                if (chasingRavi) styleStats.humanChasesOnRavi++;

                if (styleStats.humanStuckTurns >= 2 && Math.random() < 0.72) {
                    if (styleStats.humanStuckTurns >= 3) styleStats.humanStuckTurns = 0;
                    return { speaker: raviSeat, category: 'position_human_stuck', emoji: pick(['😂', '😆']) };
                }

                if (chasingRavi && (styleStats.humanChasesOnRavi >= 1 || styleStats.humanCuts >= 1) && Math.random() < 0.68) {
                    styleStats.humanChasesOnRavi = 0;
                    return { speaker: raviSeat, category: 'aggressive_tricks', emoji: pick(['😏', '😂', '😆']) };
                }

                if ((moveInfo.landedOnSafe && styleStats.humanSafeLandings >= 2) ||
                    (humanSnap.safeStars >= 2 && humanSnap.outerLoops.length === humanSnap.safeStars)) {
                    if (Math.random() < 0.72) {
                        styleStats.humanSafeLandings = 0;
                        return { speaker: raviSeat, category: 'conservative_play', emoji: pick(['😂', '😏', '😆']) };
                    }
                }

                for (var hi = 0; hi < humanSnap.outerLoops.length; hi++) {
                    if (humanSnap.outerLoops[hi].safe || humanSnap.outerLoops[hi].prog < 6) continue;
                    for (var ri = 0; ri < raviSnap.outerLoops.length; ri++) {
                        var dAhead = (humanSnap.outerLoops[hi].loop - raviSnap.outerLoops[ri].loop + 52) % 52;
                        if (dAhead >= 1 && dAhead <= 6 && Math.random() < 0.65) {
                            return { speaker: raviSeat, category: 'position_human_in_crosshair', emoji: pick(['👀', '😏', '😂']) };
                        }
                    }
                }
            } else if (styleStats.humanStuckTurns >= 2 && annaSeat && Math.random() < 0.55) {
                styleStats.humanStuckTurns = 0;
                return { speaker: annaSeat, category: 'position_stuck', emoji: '✨' };
            } else if (moveInfo.landedOnSafe && styleStats.humanSafeLandings >= 2 && joeSeat && Math.random() < 0.55) {
                styleStats.humanSafeLandings = 0;
                return { speaker: joeSeat, category: 'conservative_play', emoji: '👀' };
            }
        }

        // Unprompted Ravi jokes (spaced comfortably so they remain readable)
        styleStats.turnsSinceJoke++;
        if (raviSeat && styleStats.turnsSinceJoke >= 5 && (Date.now() - styleStats.lastJokeAt) > 20000 && Math.random() < 0.55) {
            styleStats.turnsSinceJoke = 0;
            styleStats.lastJokeAt = Date.now();
            return { speaker: raviSeat, category: 'jokes', emoji: pick(['😂', '😆']), isJoke: true };
        }

        // Periodic race-gap commentary
        styleStats.turnsSinceStyleComment++;
        if (raviSeat && raviSnap && styleStats.turnsSinceStyleComment >= 2) {
            var gap = raviSnap.raceScore - humanSnap.raceScore;
            if (raviSnap.finished >= 3 && Math.random() < 0.72) {
                styleStats.turnsSinceStyleComment = 0;
                return { speaker: raviSeat, category: 'dominant_or_win', emoji: pick(['😆', '😂']) };
            }
            if (gap >= 36 && raviSnap.sum >= 45 && Math.random() < 0.55) {
                styleStats.turnsSinceStyleComment = 0;
                return { speaker: raviSeat, category: 'position_ravi_ahead', emoji: pick(['😂', '😆']) };
            }
            if (gap <= -34 && humanSnap.sum >= 45 && Math.random() < 0.55) {
                styleStats.turnsSinceStyleComment = 0;
                return { speaker: raviSeat, category: 'position_ravi_behind', emoji: pick(['👀', '🔥', '😏']) };
            }
            if (raviSnap.sum >= 65 && humanSnap.sum >= 65 && Math.abs(gap) <= 16 && Math.random() < 0.48) {
                styleStats.turnsSinceStyleComment = 0;
                return { speaker: raviSeat, category: 'position_close_race', emoji: pick(['🔥', '👀', '😏']) };
            }
        }

        // Turn-by-turn witty commentary
        if (raviSeat) {
            if (actorColor === raviSeat && raviSpokeOnSix) {
                raviSpokeOnSix = false;
                if (moveInfo.deployed && Math.random() < 0.45) {
                    return { speaker: raviSeat, category: 'ravi_deploy', emoji: pick(['😏', '🔥']) };
                }
                return null;
            }

            if (actorColor === raviSeat) {
                if (moveInfo.deployed) {
                    return { speaker: raviSeat, category: 'ravi_deploy', emoji: pick(['😏', '🔥', '😆']) };
                }
                if (moveInfo.landedOnSafe && Math.random() < 0.85) {
                    return { speaker: raviSeat, category: 'star_landing', emoji: '😏' };
                }
                if (dice >= 1 && dice <= 2 && Math.random() < 0.85) {
                    return { speaker: raviSeat, category: 'ravi_low_roll', emoji: pick(['😂', '😏']) };
                }
                if (moveInfo.moved && Math.random() < 0.78) {
                    return { speaker: raviSeat, category: 'ravi_mid_move', emoji: pick(['😏', '😆', '🔥']) };
                }
            } else if (actorColor === humanColor) {
                if (moveInfo.deployed && Math.random() < 0.88) {
                    return { speaker: raviSeat, category: 'human_deploy', emoji: pick(['😏', '😂']) };
                }
                if (dice >= 1 && dice <= 2 && Math.random() < 0.78) {
                    return { speaker: raviSeat, category: 'human_low_roll', emoji: pick(['😂', '😆']) };
                }
                if (moveInfo.moved && Math.random() < 0.58) {
                    return { speaker: raviSeat, category: 'human_mid_move', emoji: pick(['😏', '👀', '😂']) };
                }
            } else if (roles[actorColor] && roles[actorColor] !== 'human') {
                if (Math.random() < 0.38) {
                    return { speaker: raviSeat, category: 'bot_banter', emoji: pick(['😏', '😂']) };
                }
            }
        }

        if (moveInfo.landedOnSafe && actorColor && roles[actorColor] && roles[actorColor] !== 'human' && roles[actorColor] !== 'ravi') {
            if (Math.random() < 0.40) {
                return {
                    speaker: actorColor,
                    category: 'star_safe',
                    emoji: roles[actorColor] === 'anna' ? '✨' : '👍'
                };
            }
        }

        if (joeSeat && Math.random() < 0.22) {
            var jSnap = getColorProgressSnapshot(joeSeat);
            var jGap = jSnap.raceScore - humanSnap.raceScore;
            if (jGap >= 30) return { speaker: joeSeat, category: 'position_ahead', emoji: '🎯' };
            if (jGap <= -30) return { speaker: joeSeat, category: 'position_behind', emoji: '👀' };
            if (jSnap.sum >= 70 && Math.abs(jGap) <= 14) return { speaker: joeSeat, category: 'position_close', emoji: '🔥' };
        }
        if (annaSeat && Math.random() < 0.20) {
            var aSnap = getColorProgressSnapshot(annaSeat);
            var aGap = aSnap.raceScore - humanSnap.raceScore;
            if (aGap >= 25) return { speaker: annaSeat, category: 'position_ahead', emoji: '😄' };
            if (aGap <= -25) return { speaker: annaSeat, category: 'position_behind', emoji: '🥺' };
        }

        return null;
    }

    /* ============================================================
       5. SARCASTIC REPLY BUILDER (NLP + LIVE BOARD + CFG)
       ============================================================ */

    function buildBotReply(persona, responderColor, analysis) {
        var intent = analysis.intent;
        var tone = analysis.tone;

        if (intent === 'REPLY_JOKE') {
            if (persona === 'ravi') {
                styleStats.lastJokeAt = Date.now();
                styleStats.turnsSinceJoke = 0;
                var intro = Math.random() < 0.55 ? (expandCFG(RAVI_CFG, 'REPLY_JOKE_INTRO', 0) + ' ') : '';
                return intro + pick(RAVI_LINES.jokes, recentJokes, 24);
            }
            if (persona === 'anna') return pick(ANNA_LINES.jokes, recentJokes, 10);
            return pick(JOE_LINES.jokes, recentJokes, 10);
        }

        if (intent === 'REPLY_QUESTION_WIN') {
            if (persona === 'ravi') return buildDynamicScoreboardReply(responderColor);
            var stand = getStandings();
            var lead = stand[0] ? getSeatDisplayName(stand[0].color) : 'Nobody';
            return persona === 'anna'
                ? ("Looks like " + lead + " is leading right now! Good luck! 😄")
                : (lead + " holds the lead. Still plenty of rolls left 🎯");
        }

        if (persona === 'ravi') {
            var raviSnap = getColorProgressSnapshot(responderColor);
            var humanSnap = getColorProgressSnapshot('yellow');
            var reply = '';

            if (intent === 'REPLY_TAUNT' && raviSnap.raceScore >= humanSnap.raceScore + 18) {
                reply = "Bold talk for someone trailing by " + (raviSnap.raceScore - humanSnap.raceScore) + " steps! " + expandCFG(RAVI_CFG, 'FLEX', 0) + " 😆😂";
            } else if (intent === 'REPLY_LUCK' && styleStats.sixCounts.yellow > (styleStats.sixCounts[responderColor] || 0) + 1) {
                reply = "Calling me lucky when you rolled " + styleStats.sixCounts.yellow + " sixes? Look in a mirror 😂";
            } else if (intent === 'REPLY_CAMPING' && humanSnap.safeStars > raviSnap.safeStars) {
                reply = "You have " + humanSnap.safeStars + " pawns parked on stars and you're lecturing me? 😂😏";
            } else {
                reply = expandCFG(RAVI_CFG, intent, 0);
            }

            if ((tone === 'angry_salty' || analysis.isShouting) && Math.random() < 0.72) {
                reply = pick(SARCASTIC_SALTY_PREFIX) + reply;
            }

            if (analysis.corrections.length > 0 && Math.random() < 0.42) {
                var badWord = analysis.corrections[0].raw.slice(0, 16);
                reply += pick(TYPO_ROAST_TEMPLATES).replace('{w}', badWord);
            }

            return reply;
        }

        if (persona === 'anna') {
            var annaRule = hasOwn(ANNA_CFG, intent) ? intent : 'REPLY_GENERIC';
            return expandCFG(ANNA_CFG, annaRule, 0);
        }

        var joeRule = hasOwn(JOE_CFG, intent) ? intent : 'REPLY_GENERIC';
        return expandCFG(JOE_CFG, joeRule, 0);
    }

    function getReactionReplyText(persona, emoji) {
        if (persona === 'ravi') {
            if (/[😂😆🤣😁]/.test(emoji)) return pick(RAVI_LINES.react_laugh);
            if (/[😤😡🤬🙄😒😠]/.test(emoji)) return pick(RAVI_LINES.react_salty);
            if (/[🔥😏😎👑💪]/.test(emoji)) return pick(RAVI_LINES.react_fire);
            if (/[😭😢🥺😞😔]/.test(emoji)) return pick(RAVI_LINES.react_sad);
            return pick(RAVI_LINES.react_generic);
        }
        if (persona === 'anna') return pick(ANNA_LINES.react_reply);
        return pick(JOE_LINES.react_reply);
    }

    /* ============================================================
       6. DOM BUBBLE, FLOATING REACTION & IDLE POKE HELPERS
       ============================================================ */

    function cancelIdlePoke() {
        if (idleTimer) {
            clearTimeout(idleTimer);
            idleTimer = null;
        }
    }

    function scheduleIdlePoke() {
        cancelIdlePoke();
        if (global.gameMode === 'pvp' || idlePokedThisTurn) return;
        var raviSeat = findSeatByPersona('ravi');
        if (!raviSeat) return;

        var session = getCurrentSession();
        // Wait until after any active Ravi bubble finishes + generous reading/thinking time
        var remainingBubble = Math.max(0, (bubbleVisibleUntil[raviSeat] || 0) - Date.now());
        var waitMs = remainingBubble + randInt(13500, 17000);

        idleTimer = setTimeout(function() {
            idleTimer = null;
            if (session !== getCurrentSession()) return;
            if (typeof document !== 'undefined' && document.hidden) return;
            if (typeof gameEnded !== 'undefined' && gameEnded) return;
            if (typeof currentPlayer === 'undefined' || currentPlayer !== 'yellow') return;
            if (typeof rollingAllowed !== 'undefined' && !rollingAllowed) return;
            if (idlePokedThisTurn) return;
            if (Date.now() < (bubbleVisibleUntil[raviSeat] || 0)) return;

            idlePokedThisTurn = true;
            speakAsBot(raviSeat, pick(RAVI_LINES.idle_poke), '😏', 0, true, 0);
        }, waitMs);
    }

    function showBubble(color, text, extraMs) {
        var el = document.getElementById('chat-bubble-' + color);
        if (!el || !text) return;

        if (bubbleTimers[color]) {
            clearTimeout(bubbleTimers[color]);
            bubbleTimers[color] = null;
        }

        var token = ++bubbleTokens[color];
        var dur = getReadableDuration(text, extraMs || 0);

        el.textContent = text;
        el.classList.remove('hidden');
        void el.offsetWidth;
        el.classList.add('show');

        bubbleVisibleUntil[color] = Date.now() + dur;

        bubbleTimers[color] = setTimeout(function() {
            if (bubbleTokens[color] !== token) return;
            el.classList.remove('show');
            bubbleVisibleUntil[color] = 0;
            setTimeout(function() {
                if (bubbleTokens[color] === token && !el.classList.contains('show')) {
                    el.classList.add('hidden');
                }
            }, 240);
        }, dur);
    }

    function showReaction(color, emoji) {
        var host = document.getElementById('reaction-pop-' + color);
        if (!host || !emoji) return;

        var span = document.createElement('span');
        span.className = 'reaction-float';
        span.textContent = emoji;
        host.appendChild(span);

        setTimeout(function() {
            if (span.parentNode) span.parentNode.removeChild(span);
        }, 1650);
    }

    function getPersonaLines(persona) {
        if (persona === 'ravi') return RAVI_LINES;
        if (persona === 'anna') return ANNA_LINES;
        if (persona === 'joe') return JOE_LINES;
        return null;
    }

    function canSpeak(color, minGapMs, bypassGlobal) {
        var now = Date.now();
        if (!bypassGlobal && (now - lastGlobalSpokeAt) < 1600) return false;
        return (now - (lastSpokeAt[color] || 0)) >= minGapMs;
    }

    function speakAsBot(color, text, emoji, delayMs, force, extraMs) {
        if (!color || !text) return;
        var session = getCurrentSession();

        setTimeout(function() {
            if (session !== getCurrentSession()) return;
            var now = Date.now();
            var minGap = (global.playerRoles && global.playerRoles[color] === 'ravi') ? 2400 : 3200;

            // Never cut off a bubble that a slow reader is still reading (unless forced by a major event/reply)
            if (!force) {
                if (now < (bubbleVisibleUntil[color] || 0)) return;
                if (!canSpeak(color, minGap, false)) return;
            }

            lastSpokeAt[color] = now;
            lastGlobalSpokeAt = now;
            showBubble(color, text, extraMs || 0);
            if (emoji) showReaction(color, emoji);
        }, delayMs || 0);
    }

    /* ============================================================
       7. PUBLIC API (window.LudoChat)
       ============================================================ */

    global.LudoChat = {
        clearAll: function() {
            cancelIdlePoke();
            idlePokedThisTurn = false;
            raviSpokeOnSix = false;

            styleStats.humanSafeLandings = 0;
            styleStats.humanChasesOnRavi = 0;
            styleStats.humanCuts = 0;
            styleStats.humanStuckTurns = 0;
            styleStats.turnsSinceStyleComment = 0;
            styleStats.turnsSinceJoke = 0;
            styleStats.lastJokeAt = 0;
            styleStats.sixCounts = { yellow: 0, red: 0, blue: 0, green: 0 };
            lastGlobalSpokeAt = 0;

            ['yellow', 'red', 'blue', 'green'].forEach(function(color) {
                if (bubbleTimers[color]) {
                    clearTimeout(bubbleTimers[color]);
                    bubbleTimers[color] = null;
                }
                bubbleTokens[color]++;
                bubbleVisibleUntil[color] = 0;
                lastSpokeAt[color] = 0;

                var el = document.getElementById('chat-bubble-' + color);
                if (el) {
                    el.classList.remove('show');
                    el.classList.add('hidden');
                }
                var pop = document.getElementById('reaction-pop-' + color);
                if (pop) pop.innerHTML = '';
            });
        },

        // Inspect calculated slow-reader screen time (ms) for any text
        getScreenTime: function(text, extraMs) {
            return getReadableDuration(text, extraMs || 0);
        },

        analyzeText: function(rawText) {
            return analyzeMessage(rawText);
        },

        tellJoke: function(colorOverride) {
            var seat = colorOverride || findSeatByPersona('ravi') || findSeatByPersona('anna') || findSeatByPersona('joe');
            if (!seat) return '';
            var role = (global.playerRoles && global.playerRoles[seat]) || 'ravi';
            var lines = getPersonaLines(role);
            if (!lines || !lines.jokes) return '';
            var joke = pick(lines.jokes, recentJokes, 24);
            styleStats.lastJokeAt = Date.now();
            speakAsBot(seat, joke, '😂', 150, true, READING_CONFIG.jokeExtraMs);
            return joke;
        },

        onEvent: function(eventType, info) {
            if (global.gameMode === 'pvp') return;
            var roles = global.playerRoles || {};
            var actor = info && info.color;
            var actorPersona = actor ? roles[actor] : null;
            var raviSeat = findSeatByPersona('ravi');
            var annaSeat = findSeatByPersona('anna');
            var joeSeat = findSeatByPersona('joe');

            if (eventType === 'game_start') {
                idlePokedThisTurn = false;
                raviSpokeOnSix = false;
                var openerColor = (raviSeat && Math.random() < 0.88) ? raviSeat : (annaSeat || joeSeat || raviSeat);
                if (openerColor) {
                    var pLines = getPersonaLines(roles[openerColor]);
                    if (pLines && pLines.opening) {
                        speakAsBot(openerColor, pick(pLines.opening), '😏', randInt(600, 1100), true, 0);
                    }
                }
                scheduleIdlePoke();
                return;
            }

            if (eventType === 'win') {
                cancelIdlePoke();
                var winner = info.color;
                var winnerRole = roles[winner];
                if (winnerRole && winnerRole !== 'human') {
                    var wLines = getPersonaLines(winnerRole);
                    if (wLines) {
                        speakAsBot(winner, pick(wLines.dominant_or_win), pick(['😆', '😂', '🏆']), 400, true, READING_CONFIG.endgameExtraMs);
                    }
                } else {
                    var loserSeat = raviSeat || joeSeat || annaSeat;
                    if (loserSeat) {
                        var lLines = getPersonaLines(roles[loserSeat]);
                        if (lLines && lLines.losing_excuses) {
                            speakAsBot(loserSeat, pick(lLines.losing_excuses), pick(['😤', '😂', '🙄']), randInt(450, 850), true, READING_CONFIG.endgameExtraMs);
                        }
                    }
                }
                return;
            }

            if (eventType === 'cut') {
                idlePokedThisTurn = false;
                raviSpokeOnSix = false;
                var victims = (info && info.capturedColors) || [];
                if (actor === 'yellow') styleStats.humanCuts++;

                if (actorPersona && actorPersona !== 'human') {
                    var aLines = getPersonaLines(actorPersona);
                    if (aLines && aLines.cut_opponent) {
                        speakAsBot(actor, pick(aLines.cut_opponent), pick(['😂', '😆', '🔥']), randInt(300, 700), true, 0);
                    }
                }

                victims.forEach(function(vColor) {
                    var vRole = roles[vColor];
                    if (vRole && vRole !== 'human') {
                        var vLines = getPersonaLines(vRole);
                        if (vRole === 'ravi' && actor === 'yellow' && styleStats.humanCuts >= 2 && Math.random() < 0.65) {
                            speakAsBot(vColor, pick(RAVI_LINES.aggressive_tricks), pick(['😏', '😤']), randInt(1000, 1650), true, 0);
                        } else if (vLines && vLines.got_cut) {
                            speakAsBot(vColor, pick(vLines.got_cut), pick(['😤', '👀', '🙄']), randInt(1000, 1650), true, 0);
                        }
                    }
                });

                if (actor !== raviSeat && victims.indexOf(raviSeat) === -1 && raviSeat && Math.random() < 0.55) {
                    speakAsBot(raviSeat, pick(RAVI_LINES.bot_banter), '😏', randInt(1900, 2600), false, 0);
                } else if (actor === raviSeat && annaSeat && Math.random() < 0.30) {
                    speakAsBot(annaSeat, pick(ANNA_LINES.banter_at_ravi), '😆', randInt(2000, 2800), false, 0);
                } else if (actor === raviSeat && joeSeat && Math.random() < 0.30) {
                    speakAsBot(joeSeat, pick(JOE_LINES.banter_at_ravi), '😏', randInt(2000, 2800), false, 0);
                }
                scheduleIdlePoke();
                return;
            }

            if (eventType === 'home_goal') {
                idlePokedThisTurn = false;
                raviSpokeOnSix = false;
                if (actorPersona && actorPersona !== 'human') {
                    var finCount = info.finishedCount || 0;
                    var hLines = getPersonaLines(actorPersona);
                    if (!hLines) return;
                    if (actorPersona === 'ravi' && finCount >= 3) {
                        speakAsBot(actor, pick(hLines.dominant_or_win), pick(['😆', '😂']), randInt(350, 750), true, 0);
                    } else if (actorPersona === 'ravi' || Math.random() < 0.78) {
                        speakAsBot(actor, pick(hLines.home_goal), pick(['😆', '🎉', '🔥']), randInt(400, 850), true, 0);
                    }
                } else if (raviSeat && Math.random() < 0.70) {
                    speakAsBot(raviSeat, "Okay okay, one pawn got home — don't throw a parade yet 🙄😂", '😏', randInt(500, 1000), false, 0);
                }
                scheduleIdlePoke();
                return;
            }

            if (eventType === 'near_win') {
                idlePokedThisTurn = false;
                if (actorPersona && actorPersona !== 'human') {
                    var nLines = getPersonaLines(actorPersona);
                    if (nLines && nLines.dominant_or_win) {
                        speakAsBot(actor, pick(nLines.dominant_or_win), pick(['😆', '😂']), randInt(350, 750), true, 0);
                    }
                }
                scheduleIdlePoke();
                return;
            }

            if (eventType === 'rolled_six') {
                idlePokedThisTurn = false;
                if (actor && hasOwn(styleStats.sixCounts, actor)) {
                    styleStats.sixCounts[actor]++;
                }
                if (actorPersona === 'ravi' && Math.random() < 0.85) {
                    raviSpokeOnSix = true;
                    // Respect any currently active Ravi bubble before replacing on a 6
                    var allowReplace = Date.now() >= (bubbleVisibleUntil[actor] || 0);
                    speakAsBot(actor, pick(RAVI_LINES.rolled_six), '😏', randInt(250, 600), allowReplace, 0);
                } else if (actor === 'yellow' && raviSeat && Math.random() < 0.65) {
                    speakAsBot(raviSeat, pick(RAVI_LINES.human_rolled_six), pick(['😂', '😏']), randInt(350, 800), false, 0);
                } else if (actorPersona && actorPersona !== 'human' && Math.random() < 0.55) {
                    var lines6 = getPersonaLines(actorPersona);
                    if (lines6 && lines6.rolled_six) {
                        speakAsBot(actor, pick(lines6.rolled_six), pick(['🔥', '😄', '👍']), randInt(350, 700), false, 0);
                    }
                }
                scheduleIdlePoke();
                return;
            }

            if (eventType === 'three_sixes') {
                idlePokedThisTurn = false;
                raviSpokeOnSix = false;
                if (actorPersona && actorPersona !== 'human') {
                    var tLines = getPersonaLines(actorPersona);
                    if (tLines && tLines.three_sixes) {
                        speakAsBot(actor, pick(tLines.three_sixes), '😂', 300, true, 0);
                    }
                } else if (raviSeat) {
                    speakAsBot(raviSeat, "Three sixes? Haha greed got you — thanks for the turn 😂", '😂', randInt(400, 850), true, 0);
                }
                scheduleIdlePoke();
                return;
            }

            if (eventType === 'move_made') {
                idlePokedThisTurn = false;
                var comment = evaluateBoardComment(actor, info || {});
                if (comment && comment.speaker) {
                    var spRole = roles[comment.speaker];
                    var spLines = getPersonaLines(spRole);
                    if (spLines && spLines[comment.category]) {
                        var text = comment.isJoke
                            ? pick(spLines[comment.category], recentJokes, 24)
                            : pick(spLines[comment.category]);
                        var extra = comment.isJoke ? READING_CONFIG.jokeExtraMs : 0;
                        speakAsBot(comment.speaker, text, comment.emoji, randInt(450, 1050), false, extra);
                    }
                }
                scheduleIdlePoke();
            }
        },

        // Always replies in rich words with character-scaled reading time
        handlePlayerMessage: function(rawText) {
            var msg = (rawText || '').trim();
            if (!msg) return;

            cancelIdlePoke();
            showBubble('yellow', msg, 0);
            if (global.LudoAudio) global.LudoAudio.playClick();

            if (global.gameMode === 'pvp') return;

            var roles = global.playerRoles || {};
            var botSeats = (global.activePlayers || []).filter(function(c) {
                return roles[c] && roles[c] !== 'human';
            });
            if (botSeats.length === 0) return;

            var analysis = analyzeMessage(msg);

            var responder = analysis.mentionedBot ? findSeatByPersona(analysis.mentionedBot) : null;
            if (!responder) {
                var raviSeat = findSeatByPersona('ravi');
                if (raviSeat && (analysis.intent === 'REPLY_JOKE' || Math.random() < 0.85)) {
                    responder = raviSeat;
                } else {
                    responder = botSeats[Math.floor(Math.random() * botSeats.length)];
                }
            }

            var persona = roles[responder];
            var replyText = buildBotReply(persona, responder, analysis);
            var replyEmoji = persona === 'ravi'
                ? (analysis.intent === 'REPLY_JOKE' ? '😂' : pick(['😆', '😂', '😏']))
                : (persona === 'anna' ? pick(['😄', '😊', '😆']) : pick(['🎯', '😏', '👀']));

            var readDelay = randInt(800, 1650);
            var extraMs = analysis.intent === 'REPLY_JOKE' ? READING_CONFIG.jokeExtraMs : 0;
            speakAsBot(responder, replyText, replyEmoji, readDelay, true, extraMs);

            if (botSeats.length > 1 && analysis.intent !== 'REPLY_JOKE' && Math.random() < 0.30) {
                var others = botSeats.filter(function(c) { return c !== responder; });
                var secondSeat = others[Math.floor(Math.random() * others.length)];
                var secondRole = roles[secondSeat];
                var chime = (persona === 'ravi' && secondRole === 'anna')
                    ? pick(ANNA_LINES.banter_at_ravi)
                    : (persona === 'ravi' && secondRole === 'joe')
                        ? pick(JOE_LINES.banter_at_ravi)
                        : null;
                if (chime) {
                    speakAsBot(secondSeat, chime, secondRole === 'anna' ? '😆' : '😏', readDelay + randInt(1600, 2400), true, 0);
                }
            }
        },

        // Always replies in WORDS tailored to the emoji reaction with character-scaled reading time
        handlePlayerReaction: function(emoji) {
            if (!emoji) return;
            cancelIdlePoke();
            showReaction('yellow', emoji);
            if (global.LudoAudio) global.LudoAudio.playClick();

            if (global.gameMode === 'pvp') return;

            var roles = global.playerRoles || {};
            var botSeats = (global.activePlayers || []).filter(function(c) {
                return roles[c] && roles[c] !== 'human';
            });
            if (botSeats.length === 0) return;

            var raviSeat = findSeatByPersona('ravi');
            var reactor = (raviSeat && Math.random() < 0.85)
                ? raviSeat
                : botSeats[Math.floor(Math.random() * botSeats.length)];
            var reactorRole = roles[reactor];

            var wordReply = getReactionReplyText(reactorRole, emoji);
            var backEmoji = reactorRole === 'ravi'
                ? pick(['😆', '😂', '😏', '🔥'])
                : (reactorRole === 'anna' ? pick(['😄', '😆', '✨']) : pick(['👀', '🎯', '😏']));

            speakAsBot(reactor, wordReply, backEmoji, randInt(650, 1250), true, 0);
        }
    };
})(window);
