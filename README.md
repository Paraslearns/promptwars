# Goodplate

Goodplate is a small, practical meal-planning assistant for students, shared households, and anyone who wants to answer the everyday question: “What can I make tonight?” It works from the ingredients a person already has, the time they have available, a rough budget, serving count, and optional dietary preferences.

**Chosen vertical:** everyday meal planning and food-waste reduction. The challenge material supplied with this workspace did not include the official list of verticals or the submission-guide link, so this project uses meal planning as its stated vertical and avoids claiming an official category name.

## Approach and logic

1. The person enters ingredients, selects 15, 30, or 45 minutes, chooses a per-serving budget, and sets servings and optional vegetarian, vegan, gluten-free, and dairy-free preferences.
2. Goodplate filters a small, hand-written recipe catalogue by time, budget, and the selected dietary tags. It ranks the remaining recipes by ingredient overlap, budget fit, and time fit. Tied recipes are chosen at random to offer a little variety.
3. The result gives an estimated time and cost, a scaled ingredient list, and straightforward cooking steps. Ingredients not found in the person's list can be added to a shopping list.
4. Saved meals and the shopping list are stored in that browser's local storage. No account, API key, backend, or network request is needed for the planner.
5. If nothing from the recipe catalogue fits, Goodplate offers a clearly labelled flexible pantry starting point using up to five of the entered ingredients.

This is a self-contained static website with plain HTML, CSS, and JavaScript. It has no build step, third-party dependencies, network calls, or remote fonts.

## Run it

Open `index.html` in a current browser. The application works as a local static page. For local hosting, run `python -m http.server 8000` from this folder and open `http://localhost:8000`.

## Assumptions and limits

- Recipe costs and cooking times are rough examples, not live local pricing or guarantees. A listed cost is an estimated cost per serving; the result shows the approximate total for the selected servings.
- Ingredient matching is a simple text-overlap heuristic. It cannot understand every synonym, pantry quantity, cooking skill, or substitution.
- Dietary labels describe the sample recipes and their stated optional ingredients. The app cannot verify product labels, hidden ingredients, allergies, cross-contamination, or medical dietary needs. People with allergies must inspect every package and make their own safe decisions.
- The fallback recipe is a flexible idea, not a tested recipe. Use safe food-handling practices and cook ingredients thoroughly.
- Preferences, saved meals, and shopping items remain in browser local storage until cleared or browser data is removed. This is a single-device demo, not a synced household account.
- No external AI service is called. The assistant uses deterministic rules and a small local recipe catalogue so it remains private, predictable, inexpensive, and usable without credentials.

## Accessibility and security

The interface includes semantic page landmarks, labelled inputs, keyboard-operable controls, visible focus, a skip link, status announcements, and responsive layouts. Recipe and preference text is escaped before it is displayed. User data is not sent to a server. The app makes no claim that its suggestions are suitable for a specific medical condition.

## Project files

- `index.html` — page structure and accessible controls
- `styles.css` — responsive visual design
- `app.js` — matching, recipe display, saved meals, and shopping list

## License

MIT. See [LICENSE](LICENSE).
