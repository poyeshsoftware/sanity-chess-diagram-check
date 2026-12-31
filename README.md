# Check Sanity chess diagrams with chess.js

An editor flips a diagram to show Black's point of view. A second editor replaces the knight. The published alternative text still describes the old exercise. Neither change breaks the image. Which cards should go back through an editorial check?

This guide connects the [Sanity JavaScript client](https://www.sanity.io/docs/apis-and-sdks/js-client-getting-started) to [chess.js](https://github.com/jhlywa/chess.js). Read six-field FEN, orientation, highlight squares, alternative text and a human review snapshot. Check a **local export** or a **published public dataset**. The report lists document IDs, text boards and discrepancies. It does not write to Sanity, change a review or generate a replacement description.

## Try it in three minutes

Use Node.js 22.12 or later and npm. The examples and tests run locally after dependency installation. There is no Sanity login, paid plan or access token to configure for the examples.

```sh
git clone https://github.com/poyeshsoftware/sanity-chess-diagram-check.git
cd sanity-chess-diagram-check
npm ci
npm test
node check.js sample.json
node check.js changed.json
```

The sample contains one reviewed card. The last command deliberately exits **1**. The first changed card has the black pieces at the bottom, a knight on c3 and highlights on c3 and d5. The old description still puts the knight on d5. The second card lacks both kings and has invalid coordinates. The checker omits the preview for that one. The two cases need different fixes. In the reviewed card, Nf6+ attacks the king on g8. In the changed card the knight is on c3, so that same one-move check no longer works.

Read the flipped first card with a terminal that supports monospace text. To turn the JSON escapes into line breaks, run this from the repository root.

```sh
node --input-type=module -e "import {inspect} from './check.js'; import {readFileSync} from 'node:fs'; console.log(inspect(JSON.parse(readFileSync('changed.json'))[0]).preview)"
```

```text
1 . . . K . . . .
2 . . . . . . . .
3 . . . . . N . .
4 . . . . . . . .
5 . . . . . . . .
6 . . . . . . . .
7 . . . . . . . p
8 . k . . . . . .
  h g f e d c b a
```

Uppercase pieces are white. The letters beneath the last rank run from h to a because Black is at the bottom. The knight is on **c3** whichever way the board is shown. Switching the viewpoint does not change whose turn it is.

## Model a position card

For an existing Sanity Studio v7 project, copy [schema.js](schema.js) into your schema folder. The export is a plain document type. Import it where you already collect schema types and append it to the array. Keep other types, plugins and project settings intact.

```js
import {positionCard} from './schema.js'
// In your Studio config, assuming existingTypes is your current schema array
const schema = {types: [...existingTypes, positionCard]}
```

Try changes in a development workspace first. If you already store diagrams, it may be easier to adapt the [GROQ projection](check.js) than to create another document type. The query expects one diagram per document. For embedded arrays, include the parent ID and block key in your own mapping and keep pagination at the document level.

| Field | What the check expects |
| --- | --- |
| _id | Unique document ID. The live query sorts by this key. |
| fen | Six FEN fields, including turn and move counters. A new counter also triggers review. |
| orientation | Lowercase white or black, the side at the bottom. |
| highlights | Optional array of distinct algebraic squares such as c3 and d5. Empty squares are valid targets. |
| alt | A short, nonblank explanation of the diagram's purpose. |
| reviewed | The last approved fen, orientation, sorted highlights and alt. Empty until a person checks the card. |

## Run a read-only audit

Only connect a public dataset you administer. The optional live mode sends queries against your project's API allowance. Check usage and quotas first. Leave this step out if you only have a private dataset. Use an authorised, redacted local JSON array instead.

```sh
SANITY_PROJECT_ID=your_project_id SANITY_DATASET=your_dataset node check.js --published > report.jsonl
```

The client uses the published perspective, an explicit API date, no retries and no CDN. No token is read by this code. It reads pages of 100 using the last document ID as a cursor. A run stops after 100 requests, including any final empty page needed to confirm completion. A full last page at the limit returns an incomplete run. Busy datasets can change between requests. Rerun after writes settle or audit a frozen export.

- Standard output has one JSON object per line. The final counts go to standard error. Treat reports like source content because snapshots contain the alternative text. Never commit production output.
- Exit **0** means all sampled fields match their review snapshots. Exit **1** means the audit completed and found work. Exit **2** means it did not finish, for example because the dataset was empty, the page limit was reached or the input was unreadable. Discard partial results after exit 2.
- A missing orientation, invalid FEN, attacked nonmoving king or bad square list blocks the preview. Check the original diagram and fix those fields first. The FEN checks are structural and partial. They cannot establish reachability from the starting position or solve a tactic.
- A missing snapshot returns `unreviewed`. A changed FEN, orientation, set of highlighted squares or alternative text returns `changed-since-review`. The latter also covers edits to text alone. An empty alt value always raises a finding.

## The human review step

1. Open a card from its ID. Tab through the fields and compare the inventory line with the graphic. Check the side to move separately from the viewpoint.
2. Read the prompt with the image hidden. Does the reader have enough information to try it without being told the answer? A piece inventory can be accurate and still miss the point of a problem.
3. For the changed local example, try “White to move. White king e1 and knight c3, black king g8 and pawn a7. The marked squares are c3 and d5. Can the knight reach d5 in one move?” Verify that the prompt matches the intended exercise. If the original task was to find a check, restore the original position or rewrite the task.
4. Only after comparing the actual image, copy the approved snapshot values into the reviewed fields. Sort highlighted squares alphabetically. Rerun the report. Never automate this approval step.

For a second exercise, compare a check diagram with a stalemate diagram in [Chess Moment’s lesson on check, mate and stalemate](https://boardgammon.com/chess/learn/check-mate-stalemate/). Describe the side to move and the relevant escape squares. Decide what would give the answer away. The checker cannot decide that editorial question.

## Adapting and testing it

For a migration, retain the original card IDs. Map your fields in a copy of the query, run the checker on a small exported fixture, and leave all new review records empty. Work through the unreviewed list with an editor. The schema and the checker have no publishing hook. A published-only audit will not see your draft corrections until you publish them through your normal workflow.

The Node tests run the real query on a local 203-document fixture with groq-js and exercise the real Sanity client against a loopback HTTP response. Other cases cover viewpoint reversal, stale text, malformed squares, repeated cursors, page limits and all three exit codes. There was no hosted Studio deployment or live customer-data test. Run your own checks when adding custom types, client versions or languages.

MIT licence. Poyesh Software develops Chess Moment. This guide and the example code were made with AI assistance. [Report a problem](https://github.com/poyeshsoftware/sanity-chess-diagram-check/issues) with a small invented card. Omit your dataset details, authentication information and unpublished material.
