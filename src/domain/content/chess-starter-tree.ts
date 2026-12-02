import type { Question, StarterTreeFile } from "./schemas";

// "Chess Basics": the Beginner Chess Starter Tree (10 Skills and a Boss Quest).
// Rules follow the FIDE Laws of Chess and moves use standard algebraic notation.
// Practical Quests need only a physical board (or a free offline program), no
// account or purchase. Links appear only in the `links` field and point at FIDE.

/** File-level metadata. The Starter Tree file schema itself carries no metadata. */
export const chessBasicsMeta = {
  title: "Chess Basics",
  level: "Beginner",
} as const;

/** [text, Rationale, correct?] */
type Opt = [string, string, true?];

function q(id: string, text: string, opts: Opt[]): Question {
  return {
    id,
    text,
    options: opts.map(([t, rationale, correct], i) => ({
      id: `${id}-o${i + 1}`,
      text: t,
      correct: correct === true,
      rationale,
    })),
  };
}

export const chessBasics: StarterTreeFile = {
  outline: {
    skills: [
      {
        id: "board-and-setup",
        name: "The Board and Setting Up",
        description:
          "Name the squares, orient the board and place every piece at the start.",
        learningObjectives: [
          "Name any square using files a to h and ranks 1 to 8",
          "Set up the board correctly with the right piece on every square",
        ],
        tier: 1,
        questType: "knowledge",
        prerequisites: [],
      },
      {
        id: "piece-movement",
        name: "How the Pieces Move",
        description: "Move and capture with the king, queen, rook, bishop, knight and pawn.",
        learningObjectives: [
          "Describe how each of the six kinds of piece moves and captures",
          "List the legal moves of a piece in a given position",
        ],
        tier: 1,
        questType: "practical",
        prerequisites: ["board-and-setup"],
      },
      {
        id: "check-checkmate",
        name: "Check, Checkmate and Stalemate",
        description: "Understand how a game is won, lost or drawn.",
        learningObjectives: [
          "Name the three ways to answer a check",
          "Tell checkmate from stalemate",
        ],
        tier: 1,
        questType: "knowledge",
        prerequisites: ["piece-movement"],
      },
      {
        id: "special-moves",
        name: "Castling, En Passant and Promotion",
        description: "Use the three special moves and know when each is allowed.",
        learningObjectives: [
          "State the conditions for castling",
          "Explain en passant capture and pawn promotion",
        ],
        tier: 2,
        questType: "knowledge",
        prerequisites: ["piece-movement"],
      },
      {
        id: "algebraic-notation",
        name: "Reading and Writing Moves",
        description: "Record and replay games in standard algebraic notation.",
        learningObjectives: [
          "Write moves, captures, checks and castling in algebraic notation",
          "Replay a recorded game on a board",
        ],
        tier: 2,
        questType: "practical",
        prerequisites: ["piece-movement"],
      },
      {
        id: "piece-values",
        name: "Piece Values and Trades",
        description: "Weigh captures and exchanges using the point scale.",
        learningObjectives: [
          "Recall the usual point values of the pieces",
          "Judge whether a capture or exchange wins, loses or keeps material",
        ],
        tier: 2,
        questType: "knowledge",
        prerequisites: ["piece-movement"],
      },
      {
        id: "basic-tactics",
        name: "Basic Tactics",
        description: "Spot forks, pins, skewers and discovered attacks.",
        learningObjectives: [
          "Define a fork, a pin, a skewer and a discovered attack",
          "Check for threats and unprotected pieces before every move",
        ],
        tier: 3,
        questType: "knowledge",
        prerequisites: ["piece-values", "check-checkmate", "algebraic-notation"],
      },
      {
        id: "opening-principles",
        name: "Opening Principles",
        description: "Start a game sensibly by using the centre, development and castling.",
        learningObjectives: [
          "Apply the four opening principles in a real game",
          "Avoid early queen attacks and simple opening traps",
        ],
        tier: 3,
        questType: "practical",
        prerequisites: ["special-moves", "piece-values", "algebraic-notation"],
      },
      {
        id: "basic-checkmates",
        name: "Basic Checkmates",
        description: "Deliver mate with queen, with rook, and with two rooks.",
        learningObjectives: [
          "Checkmate a lone king with a queen and king, and with two rooks",
          "Avoid stalemate while pressing for mate",
        ],
        tier: 3,
        questType: "practical",
        prerequisites: ["check-checkmate", "piece-values", "algebraic-notation"],
      },
      {
        id: "king-pawn-endgames",
        name: "King and Pawn Endgames",
        description: "Use the king, the rule of the square and the opposition to promote pawns.",
        learningObjectives: [
          "Apply the rule of the square to a passed pawn",
          "Explain the opposition and why the king should lead its pawn",
        ],
        tier: 3,
        questType: "practical",
        prerequisites: ["special-moves", "basic-checkmates"],
      },
    ],
    bossQuests: [
      {
        name: "The Chess Apprentice's Trial",
        description:
          "Prove that you can combine the rules, tactics and endgame basics in a complete game.",
      },
    ],
  },

  skills: {
    "board-and-setup": {
      lesson: {
        body: `Chess is played on a square board of 64 squares, arranged in eight rows of eight and coloured alternately light and dark. Place the board so that each player has a light square at the right-hand corner nearest them. The columns are called files and are labelled a to h from left to right as White sees the board. The rows are called ranks and are numbered 1 to 8, starting on White's side. Every square has a name made of its file letter followed by its rank number, so the square in file e on rank 4 is e4. The square a1 is dark and h1 is light.

Each player starts with sixteen pieces: one king, one queen, two rooks, two bishops, two knights and eight pawns. White has the light-coloured pieces and Black the dark ones. White always moves first, and the players then alternate, one move each turn. Neither player may pass.

White's pawns fill the second rank and Black's pawns fill the seventh rank. The other pieces stand behind them on the first and eighth ranks. From the a-file to the h-file the order is rook, knight, bishop, queen, king, bishop, knight, rook. Remember that each queen starts on her own colour: the White queen on the light square d1 and the Black queen on the dark square d8. The two kings face each other on the e-file.

Worked example: set up White's first rank like this.

\`\`\`text
a1 rook     b1 knight   c1 bishop   d1 queen
e1 king     f1 bishop   g1 knight   h1 rook
\`\`\`

Place the eight White pawns on a2 to h2. Then mirror this on the other side: Black's rooks go on a8 and h8, the queen on d8 and the king on e8, and the Black pawns fill the seventh rank. Check your work: each queen stands on a square that matches her own colour, and the two kings stand directly opposite each other on the e-file.`,
        learningObjectives: [
          "Name any square using files a to h and ranks 1 to 8",
          "Set up the board correctly with the right piece on every square",
        ],
        searchPhrases: [
          "how to set up a chessboard",
          "chess board squares and coordinates",
          "chess starting position",
        ],
      },
      quest: {
        type: "knowledge",
        questions: [
          q("board-and-setup-q1", "How many squares does a chessboard have?", [
            ["64", "Eight files times eight ranks gives 64 squares, half of them light and half dark.", true],
            ["32", "That is how many pieces stand on the board at the start, not how many squares it has."],
            ["48", "Eight files and eight ranks make a larger grid than this."],
            ["81", "That would need nine files and nine ranks, but the board has eight of each."],
          ]),
          q("board-and-setup-q2", "On which square does the White queen start the game?", [
            ["d1", "The White queen starts on the light square d1, next to the White king.", true],
            ["e1", "This is the White king's starting square."],
            ["d8", "White's pieces start on the first and second ranks, and this square belongs to Black's queen."],
            ["c1", "A White bishop starts on this square."],
          ]),
          q("board-and-setup-q3", "Which statement about the chessboard is correct?", [
            ["Each player has a light square at the right-hand corner nearest them", "The Laws of Chess place the board this way, which is why a1 is dark and h1 is light.", true],
            ["Each player has a dark square at the right-hand corner nearest them", "That orientation would turn the colours of the whole board the wrong way round."],
            ["Files are numbered and ranks are lettered", "It is the other way round: files carry letters and ranks carry numbers."],
            ["The square a1 is light", "White's left-hand corner square is dark."],
          ]),
          q("board-and-setup-q4", "Which name identifies the square in file e on rank 4?", [
            ["e4", "A square name gives the file letter first and then the rank number.", true],
            ["4e", "Square names never begin with the rank number."],
            ["d4", "This square lies in file d, one file to the left."],
            ["e5", "This square lies on rank 5, one rank further up."],
          ]),
          q("board-and-setup-q5", "Which pieces stand on White's first rank, from the a-file to the h-file?", [
            ["Rook, knight, bishop, queen, king, bishop, knight, rook", "The pieces mirror each other around the royal pair, with each queen on her own colour.", true],
            ["Rook, knight, bishop, king, queen, bishop, knight, rook", "The king and queen have been swapped, which would put the queen on a square of the wrong colour."],
            ["Rook, bishop, knight, queen, king, knight, bishop, rook", "The knights stand beside the rooks and the bishops stand beside the royal pair."],
            ["Knight, rook, bishop, queen, king, bishop, rook, knight", "Rooks occupy the corners of the board."],
          ]),
        ],
      },
    },

    "piece-movement": {
      lesson: {
        body: `Each kind of piece moves in its own way. A piece captures by moving onto a square occupied by an enemy piece, which is then removed from the board. A piece may never land on a square that holds a piece of its own colour.

The rook moves any number of squares along a rank or a file. The bishop moves any number of squares diagonally, so it stays on squares of one colour for the whole game. The queen combines both and moves like a rook or a bishop. Rooks, bishops and queens cannot jump over other pieces. The king moves one square in any direction, but never onto a square that an enemy piece attacks.

The knight moves in an L-shape: two squares along a rank or file, then one square at a right angle. It is the only piece that jumps over others. A pawn moves straight forward one square, and from its starting square it may advance two squares if both squares ahead are empty. Its capture is different: it takes one square diagonally forward, and it cannot capture the piece standing directly in front of it.

Worked example: at the start, a knight on g1 could in principle reach e2, f3 and h3. The square e2 holds its own pawn, so only f3 and h3 are available. A rook on a1 has no moves yet, because its own pawn on a2 and its own knight on b1 block it. A queen on d4 of an empty board attacks 27 squares, which shows why a central queen is so powerful.

Learning movement is a hands-on job, so use a real board for your Quest. Before you test any piece, predict where it can go, then check your prediction by moving it.`,
        learningObjectives: [
          "Describe how each of the six kinds of piece moves and captures",
          "List the legal moves of a piece in a given position",
        ],
        searchPhrases: [
          "how chess pieces move",
          "chess knight move L shape",
          "how do pawns capture in chess",
        ],
      },
      quest: {
        type: "practical",
        task: [
          "You need a chessboard and pieces (a free offline chess program also works), but no account or purchase. Write your predictions before you check them.",
          "",
          "1. First, put one knight on d4 of an otherwise empty board and write down every square it can move to; then check by moving it. Repeat with the knight on a1.",
          "2. Second, put a bishop on c1 of an empty board and list every square it reaches.",
          "3. Third, put a queen on d4 of an empty board and count the squares it can reach.",
          "4. Fourth, put a White pawn on e2 with a Black piece on d3 and another on f3, and list all of the pawn's legal moves; then put a Black piece on e3 as well and show that the pawn's forward moves are blocked.",
          "5. The totals to compare against are 8, 2, 7 and 27 for the first three exercises.",
        ].join("\n"),
      },
    },

    "check-checkmate": {
      lesson: {
        body: `The king is the most important piece. It is never captured; instead, the game is decided by threats against it. A king is in check when an enemy piece attacks its square. A player in check must remove the check on the very next move, and no move is legal if it leaves or places that player's own king in check. There are three ways to answer a check: move the king to a square that is not attacked, capture the piece giving check, or block the line between the checking piece and the king by placing a piece in between. Blocking works only against attacks along a rank, file or diagonal, never against a knight or a pawn, and the king itself cannot capture a checking piece that is protected, although another piece may. If two pieces give check at once (a double check), only a king move helps.

Checkmate occurs when the king is in check and the player has no legal move that removes the check. The checkmated player loses and the game ends at once. Stalemate is different: the player to move has no legal move, but the king is not in check. That is a draw, not a win, so a player who is ahead must take care not to stalemate the opponent. A player who resigns loses at once, and the players may also agree a draw. A player may claim a draw when the same position appears for the third time with the same player to move, or after fifty moves by each side without a capture or a pawn move. If neither side can possibly checkmate, as with king against king, the game is drawn at once. Because each king attacks the squares around it, the two kings can never stand on neighbouring squares.

Worked example: this is the quickest possible checkmate, called Fool's mate. (The way moves are written here is explained in a later Skill.)

\`\`\`text
1. f3 e5
2. g4 Qh4#
\`\`\`

White pushes the f-pawn one square and the g-pawn two squares, which opens the diagonal from h4 to the king on e1. Black's queen travels from d8 to h4 and gives check. White cannot capture the queen, cannot block on g3 or f2 with any piece, and the king has no safe square. The game is over.`,
        learningObjectives: [
          "Name the three ways to answer a check",
          "Tell checkmate from stalemate",
        ],
        searchPhrases: [
          "chess check checkmate stalemate explained",
          "how to get out of check in chess",
          "fool's mate",
        ],
      },
      quest: {
        type: "knowledge",
        questions: [
          q("check-checkmate-q1", "Which of these is NOT a legal way to answer a check?", [
            ["Ignore it and make a move elsewhere that leaves the check in place", "A check must be removed at once, so a move that leaves the king attacked is illegal.", true],
            ["Move the king to a square that no enemy piece attacks", "This is legal whenever such a square is available."],
            ["Capture the checking piece with a piece that can legally do so", "Removing the attacker is one of the three ways to deal with a check."],
            ["Block the line between the checking piece and the king", "Interposing a piece is legal against checks that travel along a line."],
          ]),
          q("check-checkmate-q2", "What is checkmate?", [
            ["The king is in check and the player has no legal move that removes the check", "Nothing can be done about the attack, so the player to move loses.", true],
            ["The king is not in check, but the player has no legal move", "That position is stalemate, which is a draw."],
            ["The king is in check, but a piece can still block the line", "If the line can be blocked, the check can be answered and the game continues."],
            ["The king has been captured and removed from the board", "Kings are never captured; the game ends before that could happen."],
          ]),
          q("check-checkmate-q3", "It is Black's move. Black's king is not in check, but Black has no legal move at all. What is the result?", [
            ["A draw by stalemate", "A player with no legal move who is not in check has been stalemated.", true],
            ["A win for White", "Having no legal move is checkmate only when the king is in check, and here it is not."],
            ["A win for Black", "Having no legal move never wins the game for the player who is stuck."],
            ["Black must pass and play continues", "The Laws of Chess do not allow a player to pass."],
          ]),
          q("check-checkmate-q4", "Which way of answering a check is impossible when a knight gives the check?", [
            ["Blocking by placing a piece between the knight and the king", "A knight jumps, so no square lies between it and the king to block.", true],
            ["Capturing the knight with another piece", "This works whenever one of your pieces can take the knight without exposing your king."],
            ["Moving the king to a safe square", "This works whenever a safe square is available."],
            ["Capturing the knight with a pawn", "A pawn that attacks the knight's square may take it, as long as the king is left safe."],
          ]),
          q("check-checkmate-q5", "Can the two kings ever stand on neighbouring squares?", [
            ["No, because a king may not move onto a square attacked by the other king", "Neighbouring kings would attack each other, so such a position can never arise.", true],
            ["Yes, if the move is a capture", "Capturing does not change the fact that the destination square would be attacked."],
            ["Yes, but only in the endgame", "The rules are the same in every phase of the game."],
            ["Yes, as long as neither king has moved before", "Moving history has no effect on this restriction."],
          ]),
        ],
      },
    },

    "special-moves": {
      lesson: {
        body: `Three special moves need extra care: castling, en passant and promotion.

Castling moves the king two squares toward a rook and then places that rook on the other side of the king, all as one move. White castles kingside by moving the king from e1 to g1 and the rook from h1 to f1; castling queenside puts the king on c1 and the rook on d1. It is allowed only if neither the king nor that rook has moved earlier in the game, every square between them is empty, the king is not in check (attacked by an enemy piece), and the king does not pass over or land on an attacked square. The rook itself may be attacked. In notation, O-O means kingside and O-O-O means queenside. The FIDE Laws write the same moves with zeros, 0-0 and 0-0-0, and you will meet both forms.

En passant, French for "in passing", is a pawn capture. If an enemy pawn advances two squares from its starting square and lands directly beside your pawn, you may capture it as though it had moved only one square. You must do so immediately, on the very next move, or the right is lost.

Promotion happens when a pawn reaches the farthest rank. It must be exchanged at once, as part of the same move, for a queen, rook, bishop or knight of its own colour. Keeping the pawn or choosing a king is not allowed. The queen is chosen most often, but a knight is sometimes the best choice.

Worked example: White has a pawn on e5 and Black plays the pawn from d7 to d5. White may reply exd6 en passant.

\`\`\`text
Before:  White pawn on e5, Black pawn on d5 (just advanced)
After:   White pawn on d6, Black pawn on d5 removed
\`\`\`

Notice that the capturing pawn lands on the square the Black pawn crossed, d6, not on d5. If White plays another move first, the chance to capture en passant is gone.`,
        learningObjectives: [
          "State the conditions for castling",
          "Explain en passant capture and pawn promotion",
        ],
        searchPhrases: [
          "chess castling rules",
          "en passant rule explained",
          "pawn promotion chess",
        ],
      },
      quest: {
        type: "knowledge",
        questions: [
          q("special-moves-q1", "After White castles kingside, where do the king and the rook stand?", [
            ["King on g1 and rook on f1", "The king moves two squares toward the rook, and the rook lands on the square the king crossed.", true],
            ["King on f1 and rook on g1", "The king travels two squares, so it passes over f1 and ends one square further."],
            ["King on c1 and rook on d1", "That is the result of castling on the other wing of the board."],
            ["King on g1 and rook on h1", "The rook jumps over the king, so it cannot stay in its corner."],
          ]),
          q("special-moves-q2", "Which of these does NOT stop White from castling?", [
            ["The rook that would take part in castling is attacked by an enemy piece", "Only the king's squares matter; an attacked rook is no obstacle.", true],
            ["The king has already moved earlier in the game, even if it came back", "Once the king has moved, the right to castle is lost for good."],
            ["The king is in check at this moment", "Castling is never allowed as a way out of check."],
            ["The king would cross a square attacked by an enemy piece", "The king may not pass over an attacked square while castling."],
          ]),
          q("special-moves-q3", "When may White capture en passant?", [
            ["Only on the move immediately after an enemy pawn advances two squares and stops beside White's pawn", "The right exists for one move only.", true],
            ["At any later turn, as long as the enemy pawn is still standing there", "The right expires if it is not used at once."],
            ["Whenever an enemy pawn stands on a neighbouring file", "The enemy pawn must have just made a double step to land beside the capturing pawn."],
            ["Only when the enemy pawn is on the seventh rank", "The trigger is the double step, and the capturing pawn always stands on its fifth rank."],
          ]),
          q("special-moves-q4", "Which pieces may a pawn become when it reaches the last rank?", [
            ["A queen, rook, bishop or knight of its own colour", "These four choices are the only ones allowed, and the choice is made as part of the move.", true],
            ["Only a queen", "Three other pieces are allowed as well."],
            ["Any piece, including a second king", "A king can never be added; each side keeps exactly one."],
            ["Only a piece that has already been captured", "There is no such limit on the choice."],
          ]),
          q("special-moves-q5", "A White pawn stands on e5 and Black plays the pawn from d7 to d5. On which square does the White pawn end up if White captures en passant?", [
            ["d6", "The capturing pawn lands on the square the enemy pawn passed over.", true],
            ["d5", "That is the square the enemy pawn occupies, and it is removed from the board instead."],
            ["e6", "A pawn captures diagonally, so it cannot stay on its own file."],
            ["f6", "The capturing pawn moves toward the file of the pawn it takes."],
          ]),
        ],
      },
    },

    "algebraic-notation": {
      lesson: {
        body: `Algebraic notation is the standard way to record chess moves, and it is the system required by the FIDE Laws of Chess. A move is written as a letter for the piece followed by the destination square. The letters are K for king, Q for queen, R for rook, B for bishop and N for knight, because K is already taken by the king. Pawns have no letter, so a pawn move to e4 is simply e4.

A capture adds an x before the destination square: Bxc6 means a bishop captures on c6. A pawn capture begins with the file the pawn left, so exd5 means the e-pawn captures on d5. A plus sign shows check, an attack on the king, and a hash sign shows checkmate, a check that cannot be answered, which wins the game.

Castling and promotion have two common spellings. The FIDE Laws (Appendix C) write castling as 0-0 for kingside and 0-0-0 for queenside, with zeros, and a promotion as the pawn's move plus the new piece, such as d8Q. Computer notation (PGN) writes O-O and O-O-O with the capital letter O, and promotion as e8=Q. Both spellings are understood, so learn to read each.

If two identical pieces can move to the same square, add the file letter of the piece that moves, or its rank number if both stand on the same file. So Nbd2 means that the knight from the b-file goes to d2.

Moves are numbered in pairs, with White's move first and Black's reply second.

Worked example: play these moves on a board, one at a time.

\`\`\`text
1. e4 e5
2. Nf3 Nc6
3. Bb5 a6
4. Ba4 Nf6
5. O-O Be7
\`\`\`

White opens with the e-pawn, develops the knight from g1 to f3, brings the bishop from f1 to b5 and retreats it to a4, and then castles kingside (0-0 in FIDE style). In the final position White's king stands on g1 and the rook on f1. Black has developed two knights and a bishop.

Writing moves down lets you replay a game later and find your mistakes.`,
        learningObjectives: [
          "Write moves, captures, checks and castling in algebraic notation",
          "Replay a recorded game on a board",
        ],
        searchPhrases: [
          "chess notation explained",
          "algebraic notation chess for beginners",
          "how to write chess moves",
        ],
      },
      quest: {
        type: "practical",
        task: [
          "You need a chessboard, pieces, paper and a pencil (a free offline chess program also works), with no account or purchase.",
          "",
          "1. First, play through the moves of the worked example on a board and write down where the White king, White rook, White bishop and White knight stand at the end.",
          "2. Second, play at least ten moves per side against a friend, or play both sides yourself, and write each move on paper as you make it: pawn moves have no letter, captures use `x`, check uses a plus sign and castling uses `O-O` or `0-0`, whichever you prefer.",
          "3. Third, reset the board and replay your sheet from the first move. If a move cannot be replayed, find the mistake and correct the sheet.",
          "4. The Quest is complete when your sheet replays to exactly the position you stopped in.",
        ].join("\n"),
      },
    },

    "piece-values": {
      lesson: {
        body: `Players compare material with a rough point scale. A pawn is worth 1 point, a knight 3, a bishop 3, a rook 5 and a queen 9. The king can never be traded, so it has no value on the scale. At the start each side holds 39 points of material without the king. These numbers are guides, not rules, but they help you decide whether a capture or an exchange is good.

To judge a capture, count what each side gains and loses. Take a simple exchange: your bishop captures an enemy knight, and an enemy pawn captures your bishop. You gained 3 points and lost 3, so the trade is equal. Trading a knight for a rook gains you 2 points, which players call winning the exchange. Giving a rook for a bishop or a knight loses the exchange.

Before any capture, ask whether the target is protected. If your queen captures a pawn that another pawn protects, you give up 9 points for 1, which is a disaster. Always check who attacks a square before you move there.

Values depend on the position. Two bishops together often beat a bishop and a knight in open positions, a passed pawn close to promotion can be worth far more than 1 point, and a safe king matters more than any piece. When you are ahead in material, trading pieces generally helps you, because an extra piece counts for more when fewer pieces remain.

Worked example: you have a rook, a bishop and three pawns, which makes 5 + 3 + 3 = 11 points. Your opponent has a rook, a knight and two pawns, which makes 5 + 3 + 2 = 10 points. You are ahead by 1 point, the value of one pawn, so trading a pair of rooks is reasonable and keeps your small lead while the board gets simpler.`,
        learningObjectives: [
          "Recall the usual point values of the pieces",
          "Judge whether a capture or exchange wins, loses or keeps material",
        ],
        searchPhrases: [
          "chess piece values",
          "winning the exchange in chess",
          "when to trade pieces in chess",
        ],
      },
      quest: {
        type: "knowledge",
        questions: [
          q("piece-values-q1", "About how many pawns is a rook worth on the usual point scale?", [
            ["Five pawns", "A rook is worth 5 points on the usual scale.", true],
            ["Three pawns", "That is the usual value of a bishop or a knight."],
            ["Nine pawns", "That is the value given to a queen."],
            ["Two pawns", "A rook is much stronger than that."],
          ]),
          q("piece-values-q2", "Which trade wins material for you?", [
            ["Giving your knight to capture the opponent's rook", "You give 3 points and receive 5, so you win the exchange.", true],
            ["Giving your rook to capture the opponent's bishop", "You give 5 points and receive 3, so you lose the exchange."],
            ["Giving your bishop to capture the opponent's knight", "Both pieces are worth 3 points, so the trade is even."],
            ["Giving your queen to capture the opponent's rook", "The queen is worth far more than the piece it takes, so you lose material."],
          ]),
          q("piece-values-q3", "Your queen captures a pawn that is protected by an enemy pawn. What usually happens?", [
            ["The pawn recaptures and you lose the queen for a pawn", "A protected piece can be taken back, and the queen is worth far more than a pawn.", true],
            ["You win a pawn at no cost", "A protected piece can be retaken, so the capture has a price."],
            ["The trade is equal because one piece of each side is captured", "The pieces are worth very different amounts, so the trade is lopsided."],
            ["The capture is illegal because the pawn is protected", "Capturing a protected piece is legal; it is just usually unwise."],
          ]),
          q("piece-values-q4", "Why are piece values only a guide?", [
            ["Because position, king safety and open lines can make a piece worth more or less than its number", "The scale ignores everything about the actual position.", true],
            ["Because each tournament chooses its own values", "The Laws of Chess assign no values at all; the scale is a rule of thumb among players."],
            ["Because values change after the tenth move", "The numbers do not depend on the move number."],
            ["Because the king's value is added to the total", "The king is left out of the scale because it cannot be traded."],
          ]),
          q("piece-values-q5", "You are ahead in material. Which plan is generally sound?", [
            ["Trade pieces when it is safe to do so, keeping your lead", "Fewer pieces on the board make an extra piece count for more.", true],
            ["Avoid every trade so that the extra material stays on the board", "Refusing all trades lets the opponent keep attacking chances alive."],
            ["Give up your queen to simplify the position", "That would throw away a large part of your lead."],
            ["Trade off your own pawns and keep every piece", "Without pawns it is much harder to convert an advantage, because pawns can promote."],
          ]),
        ],
      },
    },

    "basic-tactics": {
      lesson: {
        body: `A tactic is a short sequence of forcing moves that wins material or delivers checkmate. Four patterns appear again and again.

A fork is one piece attacking two or more enemy pieces at once, so the opponent can save only one. Knights are famous for forking because their jump attacks eight squares in different directions, but any piece, including a pawn, can fork.

A pin freezes a piece in line with something more important behind it. In an absolute pin the piece shields the king, so moving it off the line would be illegal. In a relative pin the piece shields a valuable piece such as the queen; it may legally move, but doing so loses that piece. A skewer is the reverse of a pin: a valuable piece in front is attacked, must move away, and then a less valuable piece behind it is captured. A discovered attack happens when one piece moves out of the way and uncovers an attack by a piece behind it. If the moving piece makes a threat as well, the opponent faces two problems at once.

Most tactics begin with checks, captures or threats, so look at these forcing moves first. Equally important, before each of your own moves, look at what the opponent's last move attacks and check whether any of your pieces is unprotected.

Worked example: Black's king stands on h8 and Black's queen on d8. A White knight on e5 is ready to jump.

\`\`\`text
Nf7+  forks the king on h8 and the queen on d8
\`\`\`

From f7 the knight attacks both h8 and d8. The check forces Black to deal with the king, and White then captures the queen with Nxd8. For this example, assume that no Black piece can capture the knight on f7.`,
        learningObjectives: [
          "Define a fork, a pin, a skewer and a discovered attack",
          "Check for threats and unprotected pieces before every move",
        ],
        searchPhrases: [
          "chess tactics for beginners",
          "chess fork pin skewer",
          "chess discovered attack",
        ],
      },
      quest: {
        type: "knowledge",
        questions: [
          q("basic-tactics-q1", "What is a fork?", [
            ["One piece attacking two or more enemy pieces at the same time", "The opponent can usually save only one of the targets.", true],
            ["Two pieces protecting each other", "Mutual protection is a defensive setup and does not attack anything."],
            ["A move that uncovers an attack by another piece", "That describes a discovered attack."],
            ["A pawn reaching the last rank", "That describes promotion."],
          ]),
          q("basic-tactics-q2", "What is true of a piece in an absolute pin?", [
            ["Moving it off the line between the attacker and its king would be illegal, because its own king would be in check", "The pinned piece shields its king from an attack.", true],
            ["It may move off the line if the move captures an enemy piece", "Even a capture is illegal when it leaves its own king in check."],
            ["It may move off the line, but the piece behind it will then be captured", "That describes a relative pin, where the piece behind is not the king and the move stays legal."],
            ["It cannot be captured while the pin lasts", "A pinned piece can be captured like any other, and attacking it again is a common way to win it."],
          ]),
          q("basic-tactics-q3", "Which description fits a skewer?", [
            ["A valuable piece is attacked and must move, so a less valuable piece behind it is captured", "The valuable piece stands in front and the cheaper piece is exposed behind it.", true],
            ["A less valuable piece in front shields a more valuable piece behind it", "That describes a relative pin, where the cheaper piece stands in front."],
            ["One piece attacks two separate enemy pieces from a single square", "That describes a fork."],
            ["A piece shields its own king from an attack", "That describes an absolute pin."],
          ]),
          q("basic-tactics-q4", "Black has a king on h8 and a queen on d8, and no other Black piece is nearby. White's knight stands on e5. Which knight move attacks both the king and the queen?", [
            ["To f7", "From f7 a knight attacks both h8 and d8.", true],
            ["To g6", "From g6 the knight checks the king on h8 but does not attack d8."],
            ["To d7", "From d7 the knight attacks neither h8 nor d8."],
            ["To c6", "From c6 the knight attacks d8 but not h8."],
          ]),
          q("basic-tactics-q5", "Which habit best helps you avoid losing pieces to simple tactics?", [
            ["Before each move, check what the opponent's last move attacks and whether your pieces are protected", "Most lost pieces were left unprotected or in line of an attack that could be seen.", true],
            ["Always reply at once with the first capture that is available", "Capturing without checking protection often loses material."],
            ["Ignore the opponent's moves and follow your own plan", "Your plan cannot work if your pieces are lost to a simple threat."],
            ["Keep the queen next to the king at all times", "That does nothing against forks, pins or skewers."],
          ]),
        ],
      },
    },

    "opening-principles": {
      lesson: {
        body: `The opening is the first phase of the game, roughly the first ten moves. Beginners do well by following a few principles rather than memorising long sequences.

First, fight for the centre. The squares e4, d4, e5 and d5 let your pieces reach both sides of the board, so start with a central pawn move such as 1. e4 or 1. d4. Second, develop your minor pieces: bring the knights and bishops off the back rank to active squares, usually knights first. Third, castle early. Castling tucks the king behind a shield of pawns and brings a rook toward the centre. Fourth, avoid wasting time: do not move the same piece again and again without a reason, do not make many edge pawn moves, and do not bring the queen out early, because enemy pieces can attack it and gain time.

Watch for simple traps. Scholar's mate is a four-move attack aimed at the f7 pawn, and it can be defended. If Black simply defends, the early queen sortie only helps Black develop.

Worked example: a sound opening for both sides.

\`\`\`text
1. e4 e5
2. Nf3 Nc6
3. Bc4 Bc5
4. O-O Nf6
5. d3 O-O
\`\`\`

Each side occupies the centre with a pawn, develops a bishop and at least one knight, and castles by move five, with only a few pawn moves. Now compare the trap to avoid.

\`\`\`text
1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6?? 4. Qxf7#
\`\`\`

Black's third move is a blunder, because the bishop on c4 protects the queen's capture on f7 and the Black king has no escape.`,
        learningObjectives: [
          "Apply the four opening principles in a real game",
          "Avoid early queen attacks and simple opening traps",
        ],
        searchPhrases: [
          "chess opening principles for beginners",
          "how to defend scholar's mate",
          "chess develop pieces and castle early",
        ],
      },
      quest: {
        type: "practical",
        task: [
          "You need a chessboard and pieces, with no account or purchase; a free offline chess program or a friend also works.",
          "",
          "1. Before you play, note your aims for White: a pawn in the centre, both knights and at least one bishop developed, castling done by move eight, and the queen still unmoved.",
          "2. Play a full game, or at least the first ten moves for each side, against a friend or by playing both sides yourself, and write down every move. Afterwards, check each of White's aims on your own sheet.",
          "3. Then replay the Scholar's mate sequence `1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7` on the board, and find a third move for Black, such as `3...g6` or `3...Qe7`, that stops the mate.",
          "4. Write one sentence on why each defence works.",
        ].join("\n"),
      },
    },

    "basic-checkmates": {
      lesson: {
        body: `To win a game you must be able to checkmate with only a few pieces. Learn three standard patterns: king and two rooks against a lone king, king and queen against king, and king and rook against king. In each case use your pieces to shrink the area the lone king may use, and then give mate on the edge of the board. A king in the middle can rarely be mated.

With two rooks, use the ladder. Place one rook on a rank to cut off the king, bring the second rook to the next rank and give check, and repeat until the king runs out of ranks. Worked example: Black's king is on e8, White's rooks are on a7 and b6, and White is to move. White plays Rb8#. The rook on a7 controls the whole seventh rank, so the king cannot step down, and the rook on b8 checks along the eighth rank and covers d8 and f8.

With king and queen, keep the queen a knight's move away from the lone king so that the area it can use keeps shrinking. Once the lone king reaches the edge, stop shadowing it and bring your own king close: a queen a knight's move from a cornered king, such as Qb6 against a king on a8, is stalemate. The mating blow is usually a queen next to the lone king, protected by your own king. For example, with White's king on f7, White's queen on g1 and Black's king on h8, White plays Qg7#.

King and rook against king uses the same ideas but needs your king's help. Cut the lone king off with the rook, march your king forward, and give mate when the kings face each other with one square between them.

Before each move, count the legal moves the lone king has. If it has none and is not in check, the game is a draw by stalemate. Aim to finish within the fifty-move rule, which lets a player claim a draw after fifty moves by each side without a capture or a pawn move.`,
        learningObjectives: [
          "Checkmate a lone king with a queen and king, and with two rooks",
          "Avoid stalemate while pressing for mate",
        ],
        searchPhrases: [
          "king and queen vs king checkmate",
          "ladder checkmate two rooks",
          "king and rook vs king checkmate",
        ],
      },
      quest: {
        type: "practical",
        task: [
          "You need a chessboard and pieces, with no account or purchase; a free offline chess program also works.",
          "",
          "In every exercise, before each of your moves, count the Black king's legal moves to avoid stalemate.",
          "",
          "1. First, put the Black king on e4 and place a White king and queen anywhere far away. Play both sides and checkmate the Black king without stalemating it, within 20 moves; write the moves down and repeat from two other starting positions.",
          "2. Second, do the same with a White king and rook against a Black king.",
          "3. Third, put two White rooks and a White king against a Black king and deliver mate with the ladder method.",
          "4. For each mate, note how many moves it took.",
        ].join("\n"),
      },
    },

    "king-pawn-endgames": {
      lesson: {
        body: `In an endgame few pieces remain and the king becomes a strong fighting piece. The usual aim is to promote a pawn to a queen. Three ideas help in king and pawn endings.

The rule of the square tells you whether a lone king can catch a passed pawn, which is a pawn with no enemy pawn ahead of it on its own file or on either neighbouring file. Imagine a square whose side runs along the pawn's file from the pawn's square to the promotion square, both included, and which extends toward the defending king. Its side is one square longer than the number of moves the pawn needs. A pawn on its starting rank is treated as if it stood one rank further on, because it may advance two squares at once. With the defender to move, the king catches the pawn if it can step into this square; if it cannot, the pawn promotes. With the pawn's side to move, push the pawn one square in your mind first and use the smaller square.

Opposition means that the two kings stand on the same file or rank with one square between them. The side that is not to move has the opposition, and the other king must give way. Use your king to support the pawn: put it in front of the pawn, not behind. A king standing on the sixth rank directly ahead of a pawn on the fifth wins, whoever is to move, except with a pawn on the edge files, where the defender may draw by reaching the corner.

Worked example: a White pawn stands on c5 and Black's king stands on h6, with Black to move. The pawn needs three moves to reach c8, so the side of the square runs from c5 to c8 and has four squares. The square covers the files c to f and the ranks 5 to 8, and the king is outside it. After 1...Kg6 2. c6 Kf6 3. c7 Ke7 4. c8=Q, the king arrives a move too late. If Black's king started on f6, inside the square, 1...Ke7 2. c6 Kd6 3. c7 Kxc7 would win the pawn.

Always count before you push a pawn, and keep your king active.`,
        learningObjectives: [
          "Apply the rule of the square to a passed pawn",
          "Explain the opposition and why the king should lead its pawn",
        ],
        searchPhrases: [
          "rule of the square chess",
          "chess opposition endgame",
          "king and pawn endgame basics",
        ],
      },
      quest: {
        type: "practical",
        task: [
          "You need a chessboard and pieces, with no account or purchase; a free offline chess program also works.",
          "",
          "1. First, set up a White pawn on c5, a White king on a1 and a Black king on h6 with Black to move, and play it out; note whether the pawn promotes. Then move the Black king to f6 and play it out again; note whether Black catches the pawn.",
          "2. Second, set up a White king on e6, a White pawn on e5 and a Black king on e8, and find White's winning plan with White to move; then try it with Black to move.",
          "3. Third, place the two kings on the same file with one square between them and work out which side has the opposition and what happens if the other side must move.",
          "4. Write a sentence for each result.",
        ].join("\n"),
      },
    },
  },

  bossQuest: {
    questions: [
      q("boss-q1", "In the starting position, on which squares do the two kings stand?", [
        ["e1 and e8", "Each king stands on the e-file, facing the other.", true],
        ["d1 and d8", "These are the queens' squares."],
        ["e1 and d8", "The kings face each other, so they share a file."],
        ["d1 and e8", "The kings face each other, so they share a file."],
      ]),
      q("boss-q2", "In ordinary (non-castling) moves, which piece is the only one that can jump over other pieces?", [
        ["The knight", "Its L-shaped move is not blocked by pieces standing in between.", true],
        ["The bishop", "It slides along diagonals and is stopped by any piece in its path."],
        ["The rook", "It slides along ranks and files and is stopped by any piece in its path."],
        ["The queen", "She slides like a rook or a bishop, so any piece in her path stops her."],
      ]),
      q("boss-q3", "After 1. f3 e5 2. g4, which Black move gives checkmate?", [
        ["Qh4", "The queen gives check along the open diagonal, and White can neither capture, block nor step aside.", true],
        ["Qg5", "The queen reaches g5, but that square does not attack the White king."],
        ["Bc5", "The bishop attacks the squares around White's kingside, but it gives no check."],
        ["Qf6", "The queen reaches f6, but that square does not attack the White king."],
      ]),
      q("boss-q4", "A White pawn reaches e8. Which choice do the rules allow?", [
        ["Replacing it with a knight", "A pawn must become a queen, rook, bishop or knight of its own colour.", true],
        ["Keeping it as a pawn", "The pawn must be exchanged as part of the same move."],
        ["Replacing it with a second king", "Each side has exactly one king."],
        ["Moving it back one square", "Pawns never move backwards."],
      ]),
      q("boss-q5", "In algebraic notation, what does Nxf3 mean?", [
        ["A knight captures a piece on f3", "The letter names the piece, the x shows a capture and the square is where the move ends.", true],
        ["A knight moves to f3 without capturing", "Moves that do not capture are written without an x."],
        ["A pawn on the f-file captures a piece", "A pawn move carries no piece letter, and this one starts with N."],
        ["A knight from f3 captures a piece", "The square at the end is where the move finishes, not where it starts."],
      ]),
      q("boss-q6", "You capture an enemy queen and lose a rook in return. On the usual point scale, what is the result?", [
        ["You gain about four points of material", "A queen is worth 9 points and a rook 5, so you come out ahead.", true],
        ["The exchange is about even", "The two pieces differ considerably in value."],
        ["You lose about four points of material", "You received the more valuable piece."],
        ["You gain about nine points of material", "You also gave something up, so your gain is smaller than the value of what you took."],
      ]),
      q("boss-q7", "A White bishop attacks a Black knight, and Black's queen stands directly behind the knight on the same diagonal. If the knight moves, the bishop captures the queen. What is this pattern called?", [
        ["A pin", "A piece is frozen in front of something more valuable behind it.", true],
        ["A fork", "A fork needs a single piece attacking two targets at once."],
        ["A skewer", "In a skewer the more valuable piece stands in front, not behind."],
        ["A discovered attack", "That needs a piece to move away and reveal an attack from another piece."],
      ]),
      q("boss-q8", "Which opening plan is the most sensible for a beginner?", [
        ["Develop the knights and bishops, then castle", "It brings pieces into play and puts the king in a safer place.", true],
        ["Move the queen out early to attack at once", "The queen can be chased by smaller pieces, which costs time."],
        ["Move the same piece several times in a row", "The other pieces stay undeveloped while the opponent builds up."],
        ["Push as many edge pawns as possible first", "Edge pawn moves rarely help control the centre or develop pieces."],
      ]),
      q("boss-q9", "Which mistake turns a won king and queen against king ending into an immediate draw?", [
        ["Leaving the lone king with no legal move while it is not in check", "A player with no legal move and no check is stalemated.", true],
        ["Giving check on every move", "Check does not end the game as a draw; mate is built from it."],
        ["Bringing your own king closer to the queen", "Your king is needed to help deliver the mate."],
        ["Delivering mate with the queen next to the king", "That ends the game with a win."],
      ]),
      q("boss-q10", "A White pawn stands on c5, the White king is far away, and Black's king is on h6. It is Black's move. What happens if both sides play well?", [
        ["The pawn promotes, because Black's king is outside the pawn's square", "The king needs more moves to reach the pawn than the pawn needs to promote.", true],
        ["Black's king catches the pawn, because it moves first", "The king is too far away, even though it moves first."],
        ["The game is drawn by stalemate", "Stalemate needs a player with no legal move, and both kings have moves here."],
        ["The pawn cannot promote while a king stands on the board", "A pawn promotes whenever it reaches the last rank, wherever the kings stand."],
      ]),
    ],
    capstoneTask: [
      "1. Play one complete game of chess on a physical board against a friend (or play both sides yourself, or use a free offline chess program), following the standard rules, and record every move in algebraic notation.",
      "2. Then review your own scoresheet and answer in writing: which opening principles did each side follow (centre, development, castling)?",
      "3. Find one capture or trade and score it with the piece values.",
      "4. Find one tactic (a fork, pin, skewer or discovered attack) that happened or was missed, and say how it works.",
      "5. Did anyone castle, capture en passant or promote a pawn? If not, set up a position where each is possible and demonstrate it.",
      "6. State how the game ended and replay the final position from your sheet.",
      "7. Finally, set up a king and queen against a king and deliver checkmate without stalemating, then test the rule of the square with a passed pawn.",
    ].join("\n"),
  },

  links: {
    "board-and-setup": [
      {
        title: "FIDE Laws of Chess (from 1 January 2023), Article 2: the initial position",
        url: "https://handbook.fide.com/chapter/E012023",
      },
    ],
    "piece-movement": [
      {
        title: "FIDE Laws of Chess (from 1 January 2023), Article 3: the moves of the pieces",
        url: "https://handbook.fide.com/chapter/E012023",
      },
    ],
    "check-checkmate": [
      {
        title: "FIDE Laws of Chess (from 1 January 2023), Articles 3.9, 5 and 9: check, the end of the game and draws",
        url: "https://handbook.fide.com/chapter/E012023",
      },
    ],
    "special-moves": [
      {
        title: "FIDE Laws of Chess (from 1 January 2023), Articles 3.7 and 3.8: en passant, promotion and castling",
        url: "https://handbook.fide.com/chapter/E012023",
      },
    ],
    "algebraic-notation": [
      {
        title: "FIDE Laws of Chess (from 1 January 2023), Appendix C: algebraic notation",
        url: "https://handbook.fide.com/chapter/E012023",
      },
    ],
  },
};
