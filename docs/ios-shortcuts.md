# iOS Shortcuts

Four shortcuts cover the main things you do in the app. Each one calls the JSON API directly, so you can run it from Siri, the Action Button, Back Tap, a widget or the Lock Screen without opening the web app.

| Shortcut | Siri phrase | API call |
|---|---|---|
| **Log Food** | "Log food" | `POST /api/entries` |
| **Calories Left** | "Calories left" | `GET /api/day/today` |
| **Log Burn** | "Log burn" | `POST /api/burns` |
| **Log Weight** | "Log weight" | `PUT /api/weights/today` |

Apple doesn't let you write `.shortcut` files by hand (they're signed), so build each one in the Shortcuts app from the steps below. Each takes about 2 minutes.

## Before you start

1. **The app is served over your tailnet** with `tailscale serve --bg 8080` (see the README). Run `tailscale serve status` on the host to get the URL, e.g. `https://calories.tail1234.ts.net`. Below this is called `BASE`.
2. **The Tailscale app on your iPhone is connected.** Shortcuts uses the phone's network. If Tailscale is off, the request times out with "The request timed out" or "A server with the specified hostname could not be found". To stay connected, turn on **Tailscale → Settings → VPN On Demand**.
3. **Test the URL once in Safari** on the phone: `BASE/api/health` should show `{"ok":true}`.

### Conventions used below

- **Text** means the *Text* action. Each shortcut starts with one holding `BASE`, so if the URL changes you only edit one line. Rename that variable to `Base URL` (tap the action's output → Rename).
- **Get Contents of URL**: tap *Show More* to set Method, Headers and Request Body. With Request Body set to **JSON**, Shortcuts sends `Content-Type: application/json` for you.
- **Number fields must be the Number type** in the JSON body, not Text. The server rejects `"350"` (a string) with `invalid_request`.
- **Errors don't stop the shortcut.** *Get Contents of URL* treats a 4xx/5xx response as success. The API always answers with `{"error": "...", "reason": "..."}` on failure, so every shortcut checks for `error` and shows `reason`.

---

## 1. Log Food

Describe the meal in plain English and Claude estimates it. Then you see what was logged and how many calories are left.

1. **Text**: `BASE` → rename the output to `Base URL`
2. **Ask for Input**
   - Input type: Text
   - Prompt: `What did you eat?`
   - (Dictation works here: tap the mic on the keyboard. When run from Siri, Siri asks the prompt out loud and you just speak.)
3. **Get Contents of URL**: `Base URL/api/entries`
   - Method: **POST**
   - Request Body: **JSON**
     - `text` (Text) = *Provided Input*
4. **Get Dictionary Value**: Get **Value** for key `error` in *Contents of URL*
5. **If** *Dictionary Value* **has any value**
   1. **Get Dictionary Value**: Get **Value** for key `reason` in *Contents of URL*
   2. **Show Alert**: `Not logged: Dictionary Value` (turn off *Show Cancel Button*)
   3. **Stop This Shortcut**
6. **End If**
7. **Get Dictionary Value**: Get **Value** for key `calories` in *Contents of URL* → **Round Number** (Ones Place) → rename to `Meal kcal`
8. **Get Dictionary Value**: Get **Value** for key `meal_type` in *Contents of URL* → rename to `Meal`
9. **Get Dictionary Value**: Get **Value** for key `items` in *Contents of URL*
10. **Repeat with Each** item in *Dictionary Value*
    1. **Get Dictionary Value**: Get **Value** for key `name` in *Repeat Item*
11. **End Repeat**
12. **Combine Text**: *Repeat Results* with **Custom** separator `, ` → rename to `Items`
13. **Get Contents of URL**: `Base URL/api/day/today` (Method GET)
14. Do steps 3–6 of [Calories Left](#2-calories-left) below to work out `Remaining`.
15. **Show Result**:
    ```
    Logged Meal kcal kcal (Meal): Items
    Remaining kcal left today
    ```

**Optional: pick the meal yourself.** By default the server guesses breakfast, lunch, dinner or snack from the time and your wording. To choose it, add **Choose from Menu** with `Breakfast`, `Lunch`, `Dinner`, `Snack` before step 3. In each option add a **Text** action with the lowercase value (`breakfast` etc.), then add a JSON field `meal_type` (Text) = *Menu Result* in step 3.

**Optional: log from the Share Sheet.** In the shortcut's details (ⓘ), turn on *Show in Share Sheet* and accept **Text**. Replace step 2 with **If** *Shortcut Input* has any value → use it, Otherwise → Ask for Input. Now you can share a recipe line or a note straight into it.

**What the errors mean:**

| `error` | What happened |
|---|---|
| `not_food` | Claude didn't find food in what you said (e.g. "ran 3 miles"). Nothing was saved. Use Log Burn for exercise. |
| `model_error` | The call to Claude failed (outage, bad API key). Nothing was saved. Try again. |
| `invalid_request` | Empty text or over 2,000 characters. |

---

## 2. Calories Left

A quick read of today: calories left, eaten, burned and macros. It also works well as a Home Screen widget.

1. **Text**: `BASE` → rename to `Base URL`
2. **Get Contents of URL**: `Base URL/api/day/today` (Method GET)
3. **Get Dictionary Value**: key `goals.calorie_goal` in *Contents of URL* → rename to `Goal`
4. **Get Dictionary Value**: key `totals.eaten_kcal` in *Contents of URL* → **Round Number** (Ones Place) → rename to `Eaten`
5. **Get Dictionary Value**: key `totals.burned_kcal` in *Contents of URL* → rename to `Burned`
6. **Calculate**: `Goal` − `Eaten` → **Calculate**: *Calculation Result* + `Burned` → **Round Number** → rename to `Remaining`
   (This is the same formula as the app: goal − eaten + burned. A negative number means you're over.)
7. **Get Dictionary Value**: key `totals.protein_g` → **Round Number** → rename to `Protein`
8. **Get Dictionary Value**: key `totals.carbs_g` → **Round Number** → rename to `Carbs`
9. **Get Dictionary Value**: key `totals.fat_g` → **Round Number** → rename to `Fat`
10. **Show Result**:
    ```
    Remaining kcal left
    Eaten Eaten · Burned Burned · Goal Goal
    P Protein g · C Carbs g · F Fat g
    ```

Dotted keys like `totals.eaten_kcal` reach into nested objects. If your iOS version doesn't accept them, use two **Get Dictionary Value** actions (first `totals`, then `eaten_kcal`).

For Siri to read it aloud, use **Speak Text** instead of (or as well as) Show Result.

---

## 3. Log Burn

Adds calories burned (a run, a workout) to today, which raises what you have left.

1. **Text**: `BASE` → rename to `Base URL`
2. **Ask for Input**: Input type **Number**, prompt `Calories burned?`, turn **Allow Decimal Numbers off** (the server only accepts whole numbers above 0)
3. **Ask for Input**: Input type **Text**, prompt `Note (optional)`, default answer empty
4. **Get Contents of URL**: `Base URL/api/burns`
   - Method: **POST**
   - Request Body: **JSON**
     - `calories` (**Number**) = the first *Provided Input*
     - `note` (Text) = the second *Provided Input*
5. Error check: same as Log Food steps 4–6
6. **Show Notification**: `Logged Provided Input kcal burned`

A blank note is stored as no note. To skip the note prompt, delete step 3 and the `note` field.

**Pairing with Apple Health:** Shortcuts can read *Find Health Samples* (Active Energy, today, sum). You could use that number instead of asking. Be careful about double-counting: run it once at the end of the day, not every time.

---

## 4. Log Weight

Saves today's weight in pounds. Logging again on the same day replaces it.

1. **Text**: `BASE` → rename to `Base URL`
2. **Ask for Input**: Input type **Number**, prompt `Weight (lb)?`, Allow Decimal Numbers **on**
3. **Get Contents of URL**: `Base URL/api/weights/today`
   - Method: **PUT**
   - Request Body: **JSON**
     - `weight_lb` (**Number**) = *Provided Input*
4. Error check: same as Log Food steps 4–6
5. **Show Notification**: `Weight saved: Provided Input lb`

**Automation idea:** In Shortcuts → Automation → *Time of Day* (e.g. 7:00 AM, daily), choose *Run After Confirmation*, and pick Log Weight so it asks you each morning.

---

## Logging a past day

`POST /api/entries` and `POST /api/burns` take an optional `date` (`YYYY-MM-DD`). For weight, put the date in the path instead of `today` (`/api/weights/2026-11-29`). Future dates are rejected. To add this to a shortcut:

1. **Choose from Menu**: `Today` / `Yesterday` / `Pick a date`
   - Today: **Current Date**
   - Yesterday: **Adjust Date** → subtract 1 day from *Current Date*
   - Pick a date: **Ask for Input** (Input type Date)
2. **Format Date**: Date Format **Custom**, format string `yyyy-MM-dd`
3. Add JSON field `date` (Text) = *Formatted Date*

## Testing from a computer on the tailnet

To tell a broken shortcut apart from a broken server:

```sh
BASE=https://calories.tail1234.ts.net
curl -s "$BASE/api/day/today" | head -c 400
curl -s -X POST "$BASE/api/entries" -H 'content-type: application/json' -d '{"text":"a banana"}'
curl -s -X POST "$BASE/api/burns"   -H 'content-type: application/json' -d '{"calories":250,"note":"walk"}'
curl -s -X PUT  "$BASE/api/weights/today" -H 'content-type: application/json' -d '{"weight_lb":180.4}'
```

The last three save real data, so delete those test entries in the app afterwards.

## Security note

The API has no login: anyone who can reach the URL can read and change your data. These shortcuts rely on the URL being reachable only inside your tailnet. Don't share them with the URL filled in, and don't switch `tailscale serve` to `tailscale funnel` (Funnel puts it on the public internet).

---

*Claude was used in the writing of this guide.*
