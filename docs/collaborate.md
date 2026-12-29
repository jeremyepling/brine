# Collaborate inside Minecraft

Double-click **brine.cmd** in the installed project. Enter the disposable WorldStudioLab save in Creative and wait for **Brine ready**. You can also use `.\scripts\Start-Client.ps1 -WithChat` in PowerShell 7. Type requests in ordinary Minecraft chat with the `@brine` prefix.

### A first conversation

1. Aim at a block and type `@brine mark River Gate`. The HUD gives its coordinates. `@brine locate River Gate` briefly highlights the spot.
2. Ask `@brine Remember that I want the gate to feel quiet and sheltered.` Follow up with `@brine How would you express that with the materials here?`
3. Type `@brine look Does the roof stand out against the skyline?` to send the current Minecraft frame with a read-only question. Your normal camera stays in place.
4. Try `@brine voice on`, close chat, then hold **F8**, speak a short request and release. The HUD echoes the recognized words. For audible answers, use `@brine spoken on`. Both start off. [Voice configuration and controls](voice.md)
5. Ask `@brine status` while a job runs. Use `@brine redirect <new request>` to interrupt it and start the replacement when it settles. Use `@brine cancel` to stop. If a build has already written blocks, `@brine undo` reverses its confirmed writes where their states still match.

### Ask for supplies

Enter any of these in the Creative lab. Use the full line in chat. Omit `@brine` in **J → Ask Brine…** or when speaking. With chat closed, hold **F8**, wait for **Listening**, speak and release. Windows transcribes on the PC. Codex interprets the words with the same rules as typing.

| Request | Result |
| --- | --- |
| `@brine Hey, give me 3 oak planks, 2 torches and a lantern.` | Adds three stacks to empty slots, preferring the hotbar, then verifies the counts. |
| `@brine put four oak planks in my hotbar` | Uses only empty hotbar slots. |
| `@brine preview give me a stack of stone and a diamond pickaxe` | Checks item names and space, then lists the proposed stacks. Repeat without “preview” to get them. |
| `@brine Which blocks would help this wall feel older?` | Discusses the design. You can have a conversation without issuing commands. |

Ask for up to twelve plain stacks. Allow an empty slot per stack and use the normal stack limit for each item. Name the exact registry ID for an installed mod item if the everyday name is ambiguous. Brine only supplies the local Creative player in the lab Overworld. It leaves existing stacks alone and never drops overflow on the ground. It does not run arbitrary slash commands or accept custom item components.

A delivery can stop partway through if a slot fills, an item count fails a game rule or you cancel. Review the confirmed items and your inventory before requesting anything missing. `@brine undo` concerns blocks only. Remove unwanted items in Creative inventory.

### Using the menu

Press **J** while looking around the lab. To change the shortcut, open **Options → Controls → Key Binds → brine → Open brine menu**.

* **Mark this block** remembers the block under your crosshair when you opened the menu, up to 96 blocks away. Enter a name and choose **Save marker**. A short burst of white end-rod sparkles appears just above the block. The name and coordinates persist after the sparkles fade.
* **Saved markers** lists your points by name. Pick one and choose **Locate** to replay its sparkles, **Use this point** to target it for builds, or **Move here** to assign it to the block you aimed at before opening the menu.
* For a bounded edit, pick a saved point, choose **Select region to…**, then pick the opposite corner. **Clear selection** returns to crosshair targeting.
* **Ask Brine…** opens chat with the prefix filled in. **Inspect view** sends the current view for critique. **Brine status** and **Cancel request** work while the agent is busy.

[Menu screenshot](../screenshots/brine-marker-menu.png) · [Marker sparkles above a riverbank](../screenshots/marker-sparkles.png)

### Reference locations

To connect two points, mark each bank independently and use **Ask Brine…** to say **“Build a curved stone bridge between West Bank and East Bank.”** Later, ask for a wider deck or a taller arch. [Bridge dimensions, previews and schematics](milestone-2.md)

| Chat | What happens |
| --- | --- |
| `@brine where` | Identify the block under the crosshair, its coordinates and the active selection. |
| `@brine mark River Gate` | Name the current ray hit (within 96 blocks). |
| `@brine markers` or `@brine markers 2` | List saved points in pages. |
| `@brine locate River Gate` | Show a burst of 32 white end-rod particles just above the point. |
| `@brine select River Gate` | Use that point as the working location for building requests. The edit resolves the current block at that position. |
| `@brine select North to South` | Use two saved markers as opposite corners of an inclusive region. A build crossing this boundary stops. Undo follows the recorded edit. |
| `@brine select clear` | Return to crosshair targeting. |
| `@brine move marker River Gate` or `@brine forget marker River Gate` | Reassign the name to the current hit or remove it. |

### Sessions, providers and voice

* `@brine session` reports the active provider, selection and saved message count while idle. `@brine history` shows recent conversation. Markers and conversation live under the project-private `local/chat-loop/` with the world, dimension and player identity. Archive these files with the matching world.
* `@brine provider codex` uses a signed-in Codex App Server session. The listener keeps its thread out of Recents and reuses the lab's recent messages after restart. An explicit `@brine look <question>` attaches a framebuffer. Ordinary chat sends structured context. The live roof survey classifies its instruction separately, without previous designs or turns.
* `@brine provider mock` exercises the text path offline. `@brine provider ollama MODEL` uses an installed model in a local Ollama service. These adapters use text. Switching providers preserves Brine's conversation history and named points. Use `@brine provider codex` to return. [Agent capabilities](agent-providers.md)
* `@brine voice off` disables recognition. `@brine spoken off` disables spoken replies. The Windows helper handles the configured push-to-talk key only for the focused Brine client and requires the open lab to authorize the hold. Text chat still works with both off.
* `@brine help` lists commands in-game. For launch, recovery and the existing watchtower features see the [building guide](in-game-building.md). For the interactive hour trial see the [acceptance test](collaboration-session-test.md).
