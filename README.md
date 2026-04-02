# Usage

## Finding your characters stats

1. Click your name in the top left and then go to "Combat"
2. The information this application uses is from the "Total" column (in yellow).

Percentages can be entered as such: 15.6% becomes 15.6 in the input.

Multipliers like `x3.21` can be enteres as `321`.

Armour pen specifically should be entered as the flat value, not the percentage.

## Using the Combat Log Analyzer

1. Enable "Detailed logs" checkbox in the Hacking page of the game
2. Click the [LOG] link, I typically do this on the losing round of a streak.
3. Rightclick anywhere in the modal that pops up, click "inspect"
4. In the dev-tools panel, find a line that starts with `<div id="combat-log-modal-content"`
5. Click that link, and just click "copy"
6. Paste the contents in the text area on the "Combat Log Analyzer" page

Fill in your own character's details and click "Analyze".

An important thing to note is that especially if you run this on a losing round, you were likely "unlucky", so it is normal for a big deviation between your dodge chance and how many times you actually dodged. The same goes for your hits.

The "Targets" section shows how much accuracy or evasion you'd need to hit 80%, 85% and so on.

The Suggestions the tool offers may or may not be accurate, but could provide a bit of guidance in choosing whether to increase evasion or accuracy (if you have to make that choice).

## Using the Damage tool

Same deal as before: enter the information on the left using the enemy stats from a losing round and your own character's stats, and the tool will give you some information about your damage.

The idea is to show the tradeoffs between crit chance, crit damage, and armor pen when clicking the "Simulate" button.

The "Budget" buttons show what would happen if you were to just reshuffle your current stats, or what happens if you were to upgrade all three stats by a given percentage.
