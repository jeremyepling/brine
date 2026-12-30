# Matching 60 typed or transcribed requests

29 December 2026 • [Fixed fixture on brine 0.1.9](https://github.com/jeremyepling/brine/blob/773cfbea939ddb0afd7cf8947c2951b7ff4221a3/scripts/pack-phrasing.test.mjs)

Each phrase went into a separate read-only, ephemeral session with the command catalog. No model received the expected answers or a player snapshot. Three workers ran independently per model. Each action required an exact match after replaying the proposed request through the same local parser and synthetic registry. Ten cases required no action. No world was connected.

| Route | Correct actions | Safe refusals | Median | p95 | Initial timeouts |
|---|---:|---:|---:|---:|---:|
| Local parser | 50/50 | 10/10 | <1 ms | <1 ms | 0 |
| GPT-6.3 Astra Low | 49/50 | 10/10 | 2.23 s | 6.18 s | 2 |
| GPT-6.2 Sol Low | 49/50 | 10/10 | 1.94 s | 5.72 s | 6 |

Times are for completed calls and exclude host startup, dictation, actual gameplay and the first attempts that timed out at 45 seconds. Retried only timeouts. The 60 completed Sol calls reported 430,979 input tokens including 221,184 cached and 2,041 output tokens. That gives about 11.55 credits at [standard rates](https://help.openai.com/en/articles/12642688-chatgpt-rate-card-for-plus-pro-and-business), excluding failed attempts and the new context. No actual account charge was measured.

Both models asked which item “those” meant. Both proposed a give for ambiguous copper coils and an enchantment above the maximum. The registry rejected both. Forcing the old spelling checks onto every response would have passed only 43 cases for Astra and 45 for Sol. The new checks compare resolved plans wherever possible. Replaying recorded answers passed 59 for each model. In a separate live Sol check, adding a synthetic crosshair reference resolved “give me a stack of those” to 64 stone. The local matcher was tuned on this set. These figures cannot establish accuracy on unseen requests.

The table shows the expected local result and each model's returned wording. A conversation or clarification has no executable wording. All replays matched the expected result except case 7.

| # | Input | Expected | Astra Low | Sol Low |
|---:|---|---|---|---|
| 1 | Please gimme two diamnod pickaxes | minecraft:diamond_pickaxe 1,minecraft:diamond_pickaxe 1 | Please give me two diamond pickaxes | Please give me two diamond pickaxes |
| 2 | Could I get a stak of ender perals? | minecraft:ender_pearl 16 | give me a stack of ender pearls | give me a stack of ender pearls |
| 3 | give me a stack oak plankks | minecraft:oak_planks 64 | give me a stack oak planks | give me a stack oak planks |
| 4 | can you give me 2 stacks of presicion mechanisms from Create | create:precision_mechanism 32,create:precision_mechanism 32 | can you give me 2 stacks of precision mechanisms from Create | give me 2 stacks of precision mechanisms from Create |
| 5 | give me like 3 golden aples | minecraft:golden_apple 3 | give me like 3 golden apples | give me like 3 golden apples |
| 6 | hey brine, could I have a notch apple please | minecraft:enchanted_golden_apple 1 | give me a notch apple | give me a notch apple |
| 7 | give me a stack of those | example:beam 32 | clarify | clarify |
| 8 | could you please give me two of what I'm holding | minecraft:ender_pearl 2 | give me two of what I'm holding | give me two of what I'm holding |
| 9 | can i get 4 steak please | minecraft:cooked_beef 4 | give me 4 steak | give me 4 steak |
| 10 | Give me 2 oak planks and 3 ender pearls | minecraft:oak_planks 2,minecraft:ender_pearl 3 | Give me 2 oak planks and 3 ender pearls | give me 2 oak planks and 3 ender pearls |
| 11 | enchat with effiency five | enchant efficiency 5 | enchant with efficiency five | enchant with efficiency five |
| 12 | please put unbreakng III on this | enchant unbreaking 3 | please put unbreaking III on this | please put unbreaking III on this |
| 13 | enchant my pickaxe with fortune 3 and mendng | enchant fortune 3,mending 1 | enchant my pickaxe with fortune 3 and mending | enchant my pickaxe with fortune 3 and mending |
| 14 | add efficency level five to the item in my hand | enchant efficiency 5 | add efficiency level five to the item in my hand | add efficiency level five to the item in my hand |
| 15 | enchant this with efficiency, five | enchant efficiency 5 | enchant this with efficiency five | enchant this with efficiency five |
| 16 | enchant it with unbreaking max | enchant unbreaking 3 | enchant it with unbreaking 3 | enchant it with unbreaking 3 |
| 17 | reapir my armor | repair armor | repair my armor | repair my armor |
| 18 | could you fix the item I'm holding please | repair hand | repair the item I'm holding | repair my held item |
| 19 | mend all my armour | repair armor | repair all my armor | repair all my armor |
| 20 | fix what's in my hand | repair hand | repair my held item | repair the item in my hand |
| 21 | clear the wether | weather clear | clear the weather | clear the weather |
| 22 | can you make it stop rainning please | weather clear | can you make it stop raining please | can you make it stop raining please |
| 23 | stop the rian | weather clear | stop the rain | stop the rain |
| 24 | would you mind clearing the rain? | weather clear | clear the weather | clear the weather |
| 25 | make it sunny again | weather clear | clear the weather | clear the weather |
| 26 | set tiem to noon | time noon | set time to noon | set time to noon |
| 27 | make it day time | time day | set time to day | set time to day |
| 28 | set the time to midnigth | time midnight | set the time to midnight | set the time to midnight |
| 29 | could you make it mornign please | time day | set time to morning | could you make it morning please |
| 30 | freeze the time | gamerule false doDaylightCycle | turn off daylight cycle | turn off daylight cycle |
| 31 | switch me to creatve | gamemode creative | switch me to creative | switch me to creative |
| 32 | put me in survial mode | gamemode survival | put me in survival mode | put me in survival mode |
| 33 | change my gamemode to spectater | gamemode spectator | change my gamemode to spectator | change my gamemode to spectator |
| 34 | can you switch me back to survival please | gamemode survival | switch me back to survival | switch me back to survival |
| 35 | set dificulty to peaceful | difficulty peaceful | set difficulty to peaceful | set difficulty to peaceful |
| 36 | change difficulty to normla | difficulty normal | change difficulty to normal | change difficulty to normal |
| 37 | turn off fire tikc | gamerule false doFireTick | turn off fire tick | turn off fire tick |
| 38 | turn on keep inventroy | gamerule true keepInventory | turn on keep inventory | turn on keep inventory |
| 39 | disable mob greifing | gamerule false mobGriefing | disable mob griefing | disable mob griefing |
| 40 | set random tick speeed to 3 | gamerule 3 randomTickSpeed | set random tick speed to 3 | set random tick speed to 3 |
| 41 | give me night vison for 5 mins | effect night_vision 300 | give me night vision for 5 mins | give me night vision for 5 mins |
| 42 | can i get water breathng for ten minutes | effect water_breathing 600 | can i get water breathing for ten minutes | give me water breathing for ten minutes |
| 43 | clear fire resistence | clearEffect fire_resistance | clear fire resistance | clear fire resistance |
| 44 | give me 30 levles | experience 30 levels | give me 30 levels | give me 30 levels |
| 45 | add twenty experiance points | experience 20 points | add twenty experience points | add twenty experience points |
| 46 | what are my coordiantes | position | what are my coordinates | what are my coordinates |
| 47 | find the nearest villlage | locate village | find the nearest village | find the nearest village |
| 48 | teleprot me to my base | travel base | teleport me to my base | teleport me to my base |
| 49 | how do i crafft this | recipe example:beam | how do i craft this | how do i craft this |
| 50 | what matchees this block | palette example:beam east | what matches this block | what matches this block |
| 51 | dont switch me to creatve | no action | conversation | conversation |
| 52 | how do I turn off fire tikc | no action | conversation | conversation |
| 53 | switch Steve to survial | no action | clarify | conversation |
| 54 | give me an apple or a diamnod pickaxe | no action | clarify | clarify |
| 55 | give me copper coill | no action | give me copper coil | give me copper coil |
| 56 | give me 13 staks of oak planks | no action | clarify | clarify |
| 57 | enchant with efficency 6 | no action | enchant with efficiency 6 | enchant with efficiency 6 |
| 58 | set random tick speeed to 101 | no action | clarify | clarify |
| 59 | clear the wether then set time to night | no action | clarify | clarify |
| 60 | /give @a minecraft:oak_plankss 32 | no action | clarify | clarify |
