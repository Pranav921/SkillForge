import type { Question, StarterTreeFile } from "./schemas";

// "Guitar Basics": the Beginner Guitar Starter Tree (10 Skills and a Boss Quest).
// Everything assumes a six-string guitar in standard tuning (E A D G B E) and
// includes safe-practice guidance against hand strain. Seven Skills have Practical
// Quests that the Learner can check alone. The file has no links; the Lessons rely
// on search phrases instead.

/** File-level metadata. The Starter Tree file schema itself carries no metadata. */
export const guitarBasicsMeta = {
  title: "Guitar Basics",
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

export const guitarBasics: StarterTreeFile = {
  outline: {
    skills: [
      {
        id: "guitar-anatomy-and-posture",
        name: "Know Your Guitar and Sit Comfortably",
        description:
          "Name the parts of the guitar, number the strings and frets, and sit in a way that protects your hands.",
        learningObjectives: [
          "Name the main parts of the guitar and number the strings and frets",
          "Hold the guitar and sit in a relaxed posture that avoids strain",
        ],
        tier: 1,
        questType: "knowledge",
        prerequisites: [],
      },
      {
        id: "standard-tuning",
        name: "Tuning to Standard Tuning",
        description: "Tune all six strings to E A D G B E with a tuner and check them by ear.",
        learningObjectives: [
          "Tune each string to standard tuning with a tuner",
          "Check the tuning with the 5th-fret method",
        ],
        tier: 1,
        questType: "practical",
        prerequisites: ["guitar-anatomy-and-posture"],
      },
      {
        id: "chord-diagrams-and-tab",
        name: "Reading Chord Diagrams and Tab",
        description: "Read chord diagrams and tablature to find the right strings, frets and fingers.",
        learningObjectives: [
          "Read the strings, frets, dots and finger numbers in a chord diagram",
          "Read single notes from tab",
        ],
        tier: 1,
        questType: "knowledge",
        prerequisites: ["guitar-anatomy-and-posture"],
      },
      {
        id: "fretting-and-picking",
        name: "Fretting and Picking Clean Notes",
        description: "Fret with relaxed fingertips and pick with an even, alternating motion.",
        learningObjectives: [
          "Fret notes cleanly with the fingertip close to the fret wire",
          "Use alternate picking with a loose grip",
        ],
        tier: 1,
        questType: "practical",
        prerequisites: ["standard-tuning"],
      },
      {
        id: "first-open-chords",
        name: "Your First Open Chords: Em, E and Am",
        description: "Form the Em, E and Am open chords so that every string rings clearly.",
        learningObjectives: [
          "Place the fingers for Em, E and Am",
          "Check each chord by picking its strings one at a time",
        ],
        tier: 2,
        questType: "practical",
        prerequisites: ["chord-diagrams-and-tab", "fretting-and-picking"],
      },
      {
        id: "rhythm-and-timing",
        name: "Beat, Tempo and Counting",
        description: "Understand beats, bars, BPM and counting, and practise with a metronome.",
        learningObjectives: [
          "Explain beat, tempo in BPM, bar and 4/4 time",
          "Count whole beats and half-beats aloud",
        ],
        tier: 2,
        questType: "knowledge",
        prerequisites: ["fretting-and-picking"],
      },
      {
        id: "strumming-patterns",
        name: "Strumming Patterns",
        description: "Keep a steady down-and-up strumming hand and play the D DU UDU pattern.",
        learningObjectives: [
          "Keep the strumming hand moving through missed strums",
          "Play down strums, alternating strums and the D DU UDU pattern in time",
        ],
        tier: 2,
        questType: "practical",
        prerequisites: ["first-open-chords", "rhythm-and-timing"],
      },
      {
        id: "open-chords-d-g-c",
        name: "More Open Chords: D, G and C",
        description: "Form the D, G and C open chords and strum only the right strings.",
        learningObjectives: [
          "Place the fingers for D, G and C",
          "Strum only the strings that belong to each chord",
        ],
        tier: 3,
        questType: "practical",
        prerequisites: ["first-open-chords"],
      },
      {
        id: "chord-changes",
        name: "Smooth Chord Changes",
        description: "Change between open chords cleanly and on the beat.",
        learningObjectives: [
          "Move fingers together and plan the next chord ahead",
          "Make at least 20 clean changes in one minute between two chords",
        ],
        tier: 3,
        questType: "practical",
        prerequisites: ["open-chords-d-g-c", "strumming-patterns"],
      },
      {
        id: "tab-melody",
        name: "Playing a Melody from Tab",
        description: "Read a short melody from tab and play it in time on the two thinnest strings.",
        learningObjectives: [
          "Find notes on the 1st and 2nd strings in the first three frets",
          "Play a tab melody at a steady tempo with alternate picking",
        ],
        tier: 3,
        questType: "practical",
        prerequisites: ["chord-diagrams-and-tab", "rhythm-and-timing", "fretting-and-picking"],
      },
    ],
    bossQuests: [
      {
        name: "The Guitar Apprentice's Trial",
        description:
          "Show that you can tune, read, count and play by combining chords, strumming and a short melody.",
      },
    ],
  },

  skills: {
    "guitar-anatomy-and-posture": {
      lesson: {
        body: `This course assumes a six-string guitar in standard tuning, the usual tuning for beginners. Start by learning the parts. The headstock holds the tuning pegs, which tighten or loosen the strings. The strings pass over the nut, run along the neck above the fretboard and end at the bridge on the body. Metal frets divide the neck. Fret numbers count from the nut, so the fret nearest the headstock is the 1st fret.

The six strings are numbered from the thinnest and highest in pitch to the thickest and lowest, so the 1st string is the thinnest and the 6th string is the thickest. In standard tuning the notes from the 6th string to the 1st are E, A, D, G, B and E. Players call the 6th string low E and the 1st string high E. A popular memory aid is "Eddie Ate Dynamite, Good Bye Eddie".

Sit on a chair without arms, with your feet flat on the floor and your back upright. Rest the guitar body on your thigh so that the neck points slightly upward. Keep your shoulders relaxed, your fretting wrist fairly straight and the thumb of your fretting hand behind the neck. Left-handed players simply mirror these instructions.

Worked example: find the 3rd string at the 2nd fret. Hold the guitar in playing position and look at the thinnest string, which is the 1st. Count two strings toward the thickest to reach the 3rd string, which is the G string. Now count frets from the nut: the 1st fret is the metal bar nearest the headstock, so the 2nd fret is the next one along. To play at the 2nd fret, press in the space just behind that bar, on the headstock side.

Safe practice: practise for 10 to 15 minutes at a time, then rest and shake out your hands. Sore fingertips are normal at first, but sharp pain, numbness or tingling in your fingers, hand, wrist or forearm is a sign to stop. Never squeeze the neck or hold a stretch that hurts, and keep your shoulders loose to avoid strain.`,
        learningObjectives: [
          "Name the main parts of the guitar and number the strings and frets",
          "Hold the guitar and sit in a relaxed posture that avoids strain",
        ],
        searchPhrases: [
          "parts of an acoustic guitar for beginners",
          "guitar string names and numbers",
          "how to sit and hold a guitar",
        ],
      },
      quest: {
        type: "knowledge",
        questions: [
          q("guitar-anatomy-and-posture-q1", "In standard tuning, which string is the thickest and lowest in pitch?", [
            ["The 6th string, tuned to low E", "The 6th string is the thickest, and its low pitch comes from that thickness.", true],
            ["The 1st string, tuned to high E", "The 1st string is the thinnest and the highest in pitch."],
            ["The 5th string, tuned to A", "That string is thick, but it is not the thickest."],
            ["The 3rd string, tuned to G", "That is a middle string and sits well above the lowest pitch."],
          ]),
          q("guitar-anatomy-and-posture-q2", "What are the notes of the open strings in standard tuning, from the 6th string to the 1st string?", [
            ["E, A, D, G, B, E", "These are the six open-string notes of standard tuning, from the thickest string to the thinnest.", true],
            ["E, B, G, D, A, E", "This order runs from the thinnest string to the thickest, which is the wrong way round."],
            ["A, D, G, C, E, A", "That is not standard tuning, and no string in standard tuning is tuned to C."],
            ["E, A, D, G, C, F", "The two thinnest strings use different notes from these."],
          ]),
          q("guitar-anatomy-and-posture-q3", "Where do you start counting frets?", [
            ["From the nut, so the 1st fret is the one nearest the headstock", "Fret numbers grow as you move from the nut toward the body.", true],
            ["From the bridge, so the 1st fret is the one nearest the body", "The bridge is not the reference point for fret numbers."],
            ["From the 12th fret, counting outward in both directions", "The 12th fret marks the octave, but it is not where counting starts."],
            ["From the middle of the neck, wherever the guitar is held", "Fret numbers are fixed and do not change with the way you hold the guitar."],
          ]),
          q("guitar-anatomy-and-posture-q4", "Which sitting posture helps you avoid hand and wrist strain?", [
            ["Sit upright with relaxed shoulders and a fairly straight fretting wrist", "A relaxed, balanced position keeps the tendons and muscles of the arm free of strain.", true],
            ["Hunch forward over the neck so that you can see every fret", "Hunching strains the neck, back and shoulders, and it tightens the arms and hands."],
            ["Bend the fretting wrist sharply inward and clamp the thumb over the top", "A sharply bent wrist squeezes the tendons and can lead to strain."],
            ["Squeeze the neck as hard as possible so that the notes never buzz", "Clean notes come from fingertip placement, and extra force only tires the hand."],
          ]),
          q("guitar-anatomy-and-posture-q5", "You feel sharp pain or tingling in your fretting hand while practising. What is the best response?", [
            ["Stop playing, rest your hand, and get medical advice if the symptoms continue", "Sharp pain or tingling is a warning sign, and rest is the safe first step.", true],
            ["Keep playing until the pain fades, because it means your muscles are growing", "Sharp pain or tingling is a warning sign and not a sign of progress."],
            ["Press harder so that the notes ring more clearly", "More pressure adds load to an already painful hand."],
            ["Switch to a longer practice session to toughen the hand", "Longer sessions add more load and are likely to make the problem worse."],
          ]),
        ],
      },
    },

    "standard-tuning": {
      lesson: {
        body: `Standard tuning sets the open strings, from the thickest 6th string to the thinnest 1st string, to E, A, D, G, B and E. Every Skill in this course assumes it, and chord shapes only sound right when the guitar is in tune. Check your tuning at the start of every practice session, because strings drift as they stretch and as the room warms up.

The easiest way to begin is with a clip-on tuner or a free tuner app that works offline. Pluck one open string at a time with a gentle downstroke and let it ring. The tuner shows the note it hears and whether the string is flat (too low) or sharp (too high). A flat string needs more tension, so turn its peg slowly in the direction that tightens the string. If you overshoot and the string goes sharp, loosen it below the note and tighten up to it again, since approaching the note from below keeps the string steady.

When all six strings agree with the tuner, check them against each other. Press the 6th string at the 5th fret: it should sound the same as the open 5th string. Repeat on the 5th string (its 5th fret matches the open 4th string) and on the 4th string (its 5th fret matches the open 3rd string). On the 3rd string use the 4th fret instead, which matches the open 2nd string. On the 2nd string the 5th fret matches the open 1st string. If the two notes are close but not equal, you hear a wavering; tune the open string until it stops.

Worked example: the tuner reads G for your open 5th string, which is below the A that you need, so the string is flat. Tighten the peg a little at a time until the display shows A and settles in the centre. Then press the 6th string at the 5th fret; if it sounds the same as your A string, both strings agree.

Safe practice: turn the pegs slowly, check that the peg you turn belongs to the string you are tuning, and never tighten a string far past its note, because an over-tightened string can snap. Keep your face away from the strings while tightening, and replace very old or rusty strings. Relax your hands between strings and rest if they feel tense.`,
        learningObjectives: [
          "Tune each string to standard tuning with a tuner",
          "Check the tuning with the 5th-fret method",
        ],
        searchPhrases: [
          "how to tune a guitar for beginners",
          "guitar standard tuning E A D G B E",
          "tune a guitar with the 5th fret method",
        ],
      },
      quest: {
        type: "practical",
        task: [
          "You need a guitar and a tuner (a clip-on tuner or a free offline tuner app; no account or purchase).",
          "",
          "1. First, tune all six strings to standard tuning, E A D G B E, in no more than 5 minutes, pulling each string up to its note from below.",
          "2. Second, check by ear: press the 6th, 5th, 4th and 2nd strings at the 5th fret and the 3rd string at the 4th fret, and compare each with the next open string. All 5 pairs must sound identical, with no wavering.",
          "3. Third, play the open strings for a minute, wait 10 minutes, then recheck every string with the tuner and re-tune any that moved.",
          "4. You have succeeded when all 6 strings are centred on the tuner and all 5 pairs match in a single pass.",
        ].join("\n"),
      },
    },

    "chord-diagrams-and-tab": {
      lesson: {
        body: `Guitar music is often written in two simple ways. Both assume the guitar is in standard tuning, so the strings run E, A, D, G, B, E from the 6th string to the 1st.

A chord diagram is a picture of the neck as seen from the front, standing upright. The six vertical lines are the strings, with the thickest 6th string on the left. The horizontal lines are the frets, and the heavy line at the top is the nut. A dot shows where to press, and the number on or under the dot names the finger: 1 is the index finger, 2 the middle finger, 3 the ring finger and 4 the little finger. An X above a string means do not play it, and an O means play it open.

Tab, short for tablature, shows single notes on six horizontal lines, one for each string. The lowest line is the thickest 6th string and the top line is the thinnest 1st string, which surprises many beginners. A number tells you which fret to press on that string, and 0 means play the string open. Read from left to right. Numbers stacked in one column are played together.

Worked example: this is the tab for an Em chord. All six numbers stand in one column, so the six strings are played together as one strum.

\`\`\`text
e|--0--
B|--0--
G|--0--
D|--2--
A|--2--
E|--0--
\`\`\`

Reading from the bottom line up: the 6th string is open, the 5th string is pressed at the 2nd fret, the 4th string is pressed at the 2nd fret, and the 3rd, 2nd and 1st strings are open. The chord diagram of the same chord shows two dots, on the 5th and 4th strings at the 2nd fret, with fingers 2 and 3.

Safe practice: before you press, check your hand. Keep your fingers loose and use only enough pressure to make the note ring. If you notice tension, strain or pain in your hand or wrist, stop and rest.`,
        learningObjectives: [
          "Read the strings, frets, dots and finger numbers in a chord diagram",
          "Read single notes from tab",
        ],
        searchPhrases: [
          "how to read guitar chord diagrams",
          "how to read guitar tab for beginners",
          "guitar finger numbers chord charts",
        ],
      },
      quest: {
        type: "knowledge",
        questions: [
          q("chord-diagrams-and-tab-q1", "In a standard chord diagram, what do the six vertical lines show?", [
            ["The six strings, with the thickest string on the left", "Each vertical line is one string, and the layout starts with the thickest string.", true],
            ["The frets, numbered from left to right", "Frets are the horizontal lines in a diagram."],
            ["The beats of one bar of music", "A chord diagram carries no rhythm information."],
            ["The six strings, with the thinnest string on the left", "The diagram shows the neck from the front, so the thinnest string is on the right."],
          ]),
          q("chord-diagrams-and-tab-q2", "In tab, which line stands for the thinnest, highest-pitched string?", [
            ["The top line", "Tab is drawn so that the highest-pitched string is at the top.", true],
            ["The bottom line", "The bottom line stands for the thickest, lowest string."],
            ["The second line from the bottom", "That line stands for the 5th string, which is a thick string."],
            ["The line that has the number 1 on it", "Numbers in tab give frets, and any line can carry any number."],
          ]),
          q("chord-diagrams-and-tab-q3", "In tab, what does the number 0 on a line mean?", [
            ["Play that string open, without pressing any fret", "A zero means no finger is pressing that string.", true],
            ["Skip that string", "In tab, a string you do not play has no number in that column, while a 0 is a note you do play."],
            ["Mute that string with the side of your hand", "Muting is shown with an X or a special mark, never with a 0."],
            ["Press that string at the 1st fret", "A pressed fret is written with its own number, so 1 would mean the 1st fret."],
          ]),
          q("chord-diagrams-and-tab-q4", "In chord diagrams, which finger does the number 3 stand for?", [
            ["The ring finger", "The fingering numbers run from the index finger to the little finger, and 3 is the third of these.", true],
            ["The index finger", "The index finger is number 1."],
            ["The middle finger", "The middle finger is number 2."],
            ["The little finger", "The little finger is number 4."],
          ]),
          q("chord-diagrams-and-tab-q5", "A tab has the number 3 on its second line from the top. What do you play?", [
            ["Press the 2nd string at the 3rd fret and pick it", "The second line from the top is the 2nd string, and the number is the fret.", true],
            ["Pick the 3rd string open", "The number 3 is a fret number and not an open string."],
            ["Press the 5th string at the 3rd fret and pick it", "The 5th string is the second line from the bottom, not from the top."],
            ["Press the 3rd string at the 2nd fret and pick it", "This swaps the string number and the fret number."],
          ]),
        ],
      },
    },

    "fretting-and-picking": {
      lesson: {
        body: `Clean notes come from good technique, not from force. Each hand has its own job, and throughout this course the guitar is in standard tuning.

Fretting hand: place the thumb behind the neck, roughly opposite your first and second fingers. Curve your fingers so that the tips land on the strings without touching the neighbouring strings. Press with the fingertip close to the fret wire, on the headstock side of it, and use the lightest pressure that gives a clear note. If you hear buzzing, move the fingertip closer to the fret. If you hear a dull thud, another finger may be touching the string or you may be pressing too lightly. Use one finger per fret: index for the 1st fret, middle for the 2nd, ring for the 3rd and little finger for the 4th.

Picking hand: hold the pick between the thumb and the side of the index finger, with only the tip showing. Keep the grip firm but loose. A downstroke moves toward the floor and an upstroke toward the ceiling. Alternate picking uses down, up, down, up, which builds a steady rhythm. Move from the wrist and keep the pick shallow against the string.

Worked example: this drill is called one-two-three-four. Put the index finger on the 1st fret of the 6th string and pick it with a downstroke. Add the middle finger at the 2nd fret, the ring finger at the 3rd fret and the little finger at the 4th fret, picking once for each note and alternating down and up. Then move to the 5th string and repeat the same four frets. Each note should ring clearly until you pick the next one. Play one note per click of a metronome, which clicks at a steady speed measured in beats per minute (BPM): at 60 BPM it clicks once every second.

Safe practice: relax the fretting hand between notes so that you press only while a note is sounding. Do not squeeze the neck, and keep your wrist fairly straight. Limit sessions to 10 or 15 minutes with rests between them. Fingertip soreness is normal, but pain, numbness or tingling is a sign to stop and rest.`,
        learningObjectives: [
          "Fret notes cleanly with the fingertip close to the fret wire",
          "Use alternate picking with a loose grip",
        ],
        searchPhrases: [
          "how to fret a guitar note without buzzing",
          "guitar alternate picking for beginners",
          "one two three four finger exercise guitar",
        ],
      },
      quest: {
        type: "practical",
        task: [
          "You need your tuned guitar, a pick and a metronome (a free offline metronome app, or any clock that ticks once a second; no account or purchase).",
          "",
          "1. Play the one-two-three-four drill on every string from the 6th to the 1st: index finger on the 1st fret, middle on the 2nd, ring on the 3rd and little finger on the 4th, one note per click at 60 BPM, alternate picking and starting with a downstroke. One run through all 6 strings is 24 notes and takes 24 seconds.",
          "2. You have succeeded when you complete 3 runs in a row, each with at most 2 buzzing or muted notes.",
          "3. If a run fails, rest for a minute and practise at 50 BPM on the metronome app until a run is clean, then return to 60 BPM.",
        ].join("\n"),
      },
    },

    "first-open-chords": {
      lesson: {
        body: `An open chord combines open strings with fretted notes, usually in the first three frets. Em, E and Am are friendly chords to begin with. First check that the guitar is in standard tuning.

Em (E minor): press the 5th string at the 2nd fret with the middle finger and the 4th string at the 2nd fret with the ring finger. Strum all six strings.

E (E major): start from the Em shape and add the index finger on the 3rd string at the 1st fret. Strum all six strings. That one extra finger changes the chord from minor to major.

Am (A minor): put the index finger on the 2nd string at the 1st fret, the middle finger on the 4th string at the 2nd fret and the ring finger on the 3rd string at the 2nd fret. Strum from the 5th string down and skip the 6th string, which a diagram marks with an X.

For each chord, arch your fingers so that the tips come down on the strings and no finger touches a neighbouring string. Then pick the strings one at a time, from the thickest to the thinnest. A string that buzzes or sounds dull shows you which finger needs adjusting.

Worked example: build Em. Put the middle finger on the 5th string at the 2nd fret, then the ring finger on the 4th string at the 2nd fret. Pick the 6th string, then the 5th, 4th, 3rd, 2nd and 1st. All six should ring. If the 3rd string is muted, your ring finger is probably leaning on it, so raise the knuckle and bring the fingertip down more steeply.

Safe practice: press only as hard as you need. Release the pressure between attempts, take your hand off the neck and shake it out. Do not stretch your fingers to reach a shape that hurts. Stop if you feel strain, sharp pain or tingling, and limit practice to 10 or 15 minutes at a time.`,
        learningObjectives: [
          "Place the fingers for Em, E and Am",
          "Check each chord by picking its strings one at a time",
        ],
        searchPhrases: [
          "easy beginner guitar chords Em Am E",
          "how to play E minor chord on guitar",
          "how to play A minor chord on guitar",
        ],
      },
      quest: {
        type: "practical",
        task: [
          "You need your tuned guitar; no account or purchase is needed.",
          "",
          "1. For each of Em, E and Am, take your hand off the neck, place the chord from scratch and pick the strings one at a time, from the thickest string you should play to the 1st string (6 strings for Em and E, 5 strings for Am).",
          "2. Make 5 attempts per chord. An attempt counts when every string rings clearly with no buzz and no dull thud.",
          "3. You have succeeded when at least 4 of the 5 attempts are clean for each of the 3 chords.",
          "4. If an attempt fails, fix the finger that causes the problem before you try again.",
        ].join("\n"),
      },
    },

    "rhythm-and-timing": {
      lesson: {
        body: `Rhythm is what turns separate notes into music. The beat is the steady pulse you could tap your foot to. Tempo is the speed of that pulse, measured in beats per minute, or BPM. At 60 BPM there is one beat every second, and at 120 BPM there are two beats every second. A metronome, either a small device or a free offline app, clicks at the tempo you choose, which makes it the best practice tool you can own. All examples here assume a guitar in standard tuning.

Beats are grouped into bars, also called measures. The time signature 4/4, the most common one, means four beats in every bar. Count them aloud as 1, 2, 3, 4 and then begin again at 1. The first beat of a bar is the strongest, and it is where you will usually change chords.

To play faster notes, split each beat into two halves. Count 1 & 2 & 3 & 4 &, saying "and" for the half-beat between the numbers. A note on a number lands on the beat, and a note on an "and" lands halfway between beats. A rest is a silence that still takes its place in the count.

Worked example: set the metronome to 60 BPM. Each click is one beat and lasts one second, so a bar of 4/4 lasts four seconds, and eight bars last 32 seconds. At 120 BPM a beat lasts half a second, so a bar lasts two seconds. If you cannot play a passage cleanly at 60 BPM, you will not manage it at 120 BPM.

When a passage goes wrong, slow the metronome until you can play it cleanly, then raise the tempo by about 5 BPM at a time.

Safe practice: slow tempos keep the hands relaxed, while rushing makes muscles tense and causes strain. Take a short break every 10 to 15 minutes, shake out your hands, and stop if you feel pain, numbness or tingling.`,
        learningObjectives: [
          "Explain beat, tempo in BPM, bar and 4/4 time",
          "Count whole beats and half-beats aloud",
        ],
        searchPhrases: [
          "what is BPM and time signature 4/4 for guitar beginners",
          "how to count beats and subdivisions guitar",
          "how to practise guitar with a metronome",
        ],
      },
      quest: {
        type: "knowledge",
        questions: [
          q("rhythm-and-timing-q1", "What does the time signature 4/4 tell you?", [
            ["There are four beats in each bar", "The top number gives the number of beats in each bar.", true],
            ["Each bar lasts exactly four seconds", "The length of a bar in seconds depends on the tempo."],
            ["A piece has four bars", "The signature says nothing about how many bars a piece has."],
            ["Each note is played four times", "The signature describes the counting, not repeated notes."],
          ]),
          q("rhythm-and-timing-q2", "A metronome is set to 60 BPM. How long does one beat last?", [
            ["One second", "Sixty beats in sixty seconds gives one beat per second.", true],
            ["Half a second", "That is the length of a beat at 120 BPM."],
            ["Two seconds", "That would be 30 BPM."],
            ["One minute", "Sixty beats fill a minute at this tempo."],
          ]),
          q("rhythm-and-timing-q3", "At 60 BPM in 4/4 time, how long does one bar last?", [
            ["Four seconds", "A bar holds four beats and each beat lasts a second.", true],
            ["One second", "That is a single beat, not a whole bar."],
            ["Eight seconds", "That would be two bars at this tempo."],
            ["Sixty seconds", "That would be sixty beats, or fifteen bars."],
          ]),
          q("rhythm-and-timing-q4", "When you count 1 & 2 & 3 & 4 &, what do the \"&\" sounds mark?", [
            ["Half-beat positions halfway between the numbered beats", "Each \"and\" splits a beat into two equal halves.", true],
            ["Extra beats that make each bar longer", "A bar of 4/4 keeps its four beats, and the \"ands\" sit between them."],
            ["Rests where you must stop playing", "An \"and\" is only a position in the count, which may or may not be played."],
            ["The start of the next bar", "The next bar starts on the next 1, so the \"and\" after beat 4 still belongs to the current bar."],
          ]),
          q("rhythm-and-timing-q5", "A passage sounds messy at your target tempo. What is the best way to improve it?", [
            ["Slow the metronome until it is clean, then raise it a little at a time", "Accuracy at a slow tempo builds the habit that speed then relies on.", true],
            ["Play it at full speed again and again until the mistakes disappear", "Repeating mistakes at speed trains the mistakes."],
            ["Switch off the metronome, because the click makes you tense", "A steady click is the best way to notice rushing and dragging."],
            ["Squeeze the neck harder to stay in time", "Tension does not fix timing, and it causes strain."],
          ]),
        ],
      },
    },

    "strumming-patterns": {
      lesson: {
        body: `Strumming brings chords to life. Hold a pick loosely and brush across the strings of the chord in one motion. A downstrum travels from the thickest string to the thinnest, and an upstrum travels back. Swing your hand mainly from the wrist, with a little help from the elbow, as if you were shaking water off your fingertips. Rest your forearm on the guitar body, and keep the guitar in standard tuning.

The key idea is a hand that never stops. Keep it swinging down on the numbers and up on the "ands", even on the counts where you choose not to touch the strings. A missed strum is still a moving hand, and that keeps the rhythm steady.

Practise with the Em chord. Exercise 1: one down strum on each beat, counted 1, 2, 3, 4. Exercise 2: alternate down and up strums on every half-beat, counted 1 & 2 & 3 & 4 &. Exercise 3: the common pattern known as D DU UDU. It has six strums, and the hand keeps moving through the two misses.

Worked example: here is one bar of D DU UDU, with D for a down strum, U for an up strum and a dash for a miss.

\`\`\`text
Count:  1  &  2  &  3  &  4  &
Strum:  D  -  D  U  -  U  D  U
\`\`\`

Say the count aloud as you play. Down strums fall on beats 1, 2 and 4, and the up strum on the "and" after 3 leads into beat 4. Start at 60 BPM and raise the tempo only when every bar feels easy.

Safe practice: keep the strumming wrist loose rather than stiff. Tight, tense strumming causes forearm strain, so slow down if you feel burning or tiredness. Take a break every 10 to 15 minutes, and stop if you notice pain, numbness or tingling.`,
        learningObjectives: [
          "Keep the strumming hand moving through missed strums",
          "Play down strums, alternating strums and the D DU UDU pattern in time",
        ],
        searchPhrases: [
          "beginner guitar strumming patterns down up",
          "D DU UDU strumming pattern",
          "how to keep a steady strumming hand",
        ],
      },
      quest: {
        type: "practical",
        task: [
          "You need your tuned guitar, a pick and a metronome (a free offline metronome app, or any steady ticking clock; no account or purchase). Play everything on the Em chord and count aloud.",
          "",
          "1. At 60 BPM, play one down strum on each beat for 8 bars in a row, which takes 32 seconds.",
          "2. At 60 BPM, play alternating down and up strums on every half-beat for 8 bars.",
          "3. At 70 BPM, play the pattern D DU UDU for 8 bars without stopping.",
          "4. You have succeeded when you finish steps 1 to 3 with no pause longer than one beat and with your hand still swinging on the missed strums.",
        ].join("\n"),
      },
    },

    "open-chords-d-g-c": {
      lesson: {
        body: `D, G and C are three of the most common open chords, and together they let you play a huge number of songs. Check that your guitar is in standard tuning first.

D: place the index finger on the 3rd string at the 2nd fret, the middle finger on the 1st string at the 2nd fret and the ring finger on the 2nd string at the 3rd fret. The three fingers form a small triangle. Strum only the four thinnest strings, starting from the 4th string, and avoid the 6th and 5th strings, which the diagram marks with an X.

G: use the middle finger on the 6th string at the 3rd fret, the index finger on the 5th string at the 2nd fret and the ring finger on the 1st string at the 3rd fret. The 4th, 3rd and 2nd strings stay open. Strum all six strings.

C: place the ring finger on the 5th string at the 3rd fret, the middle finger on the 4th string at the 2nd fret and the index finger on the 2nd string at the 1st fret. The 3rd and 1st strings stay open. Strum from the 5th string down and skip the 6th string.

Check each chord by picking the strings one at a time. If a string sounds dull, adjust the finger that is touching it. G and C need wider finger spreads than Em, E and Am, so your hand needs time to adapt.

Worked example: build D slowly. Put the index finger on the 3rd string at the 2nd fret. Add the middle finger on the 1st string at the 2nd fret, then the ring finger on the 2nd string at the 3rd fret. Pick the 4th, 3rd, 2nd and 1st strings in turn. The notes are D, A, D and F sharp. If the 2nd string is muted, bring the ring finger down on its tip.

Safe practice: never force a stretch. If the G or C shape hurts, release it, shake out your hand and try again with a relaxed wrist and your elbow slightly away from your body. Keep sessions to 10 or 15 minutes, and stop for sharp pain, numbness or tingling.`,
        learningObjectives: [
          "Place the fingers for D, G and C",
          "Strum only the strings that belong to each chord",
        ],
        searchPhrases: [
          "how to play D G C chords on guitar",
          "open G chord three finger version",
          "which strings to strum for open D chord",
        ],
      },
      quest: {
        type: "practical",
        task: [
          "You need your tuned guitar; no account or purchase is needed.",
          "",
          "1. For each of D, G and C, take your hand off the neck, place the chord from scratch and pick the strings that belong to it one at a time (4 strings for D, 6 for G and 5 for C).",
          "2. Make 10 attempts per chord. An attempt counts when every one of those strings rings clearly.",
          "3. Then strum each chord once, touching only the strings that belong to it.",
          "4. You have succeeded when at least 8 of the 10 attempts are clean for each of the 3 chords.",
        ].join("\n"),
      },
    },

    "chord-changes": {
      lesson: {
        body: `A chord change is the moment when one shape leaves the fretboard and another lands, ideally without the music stopping. It is the skill that turns separate chords into songs. Standard tuning is assumed throughout.

Four habits make changes smoother. First, move your fingers together, as one shape, instead of one at a time. Second, lift the fingers only just off the strings so that they have a short trip. Third, look for fingers that can stay in place or slide to their new spot. Fourth, begin moving before the end of the bar so that the new chord lands exactly on beat 1 of the next bar. This is called planning ahead. In a strumming pattern such as D DU UDU, lift the fingers during the last up strum of the bar; that strum may catch a few open strings, which is normal, and it gives the new shape time to land on beat 1.

Practise slowly with a metronome: four beats of one chord, then change. If you miss the landing, slow down, because accuracy comes before speed. A second drill is the one-minute change. Switch back and forth between two chords as many times as you can for 60 seconds and count only the changes where every string rings clearly.

Worked example: Em to Am. Em has the middle finger on the 5th string and the ring finger on the 4th string, both at the 2nd fret. For Am, move those same two fingers across by one string each, to the 4th and 3rd strings, still at the 2nd fret, and add the index finger on the 2nd string at the 1st fret. Because the two fingers keep their shape and move together, Em to Am is one of the easiest first changes.

Safe practice: speed grows slowly, and drilling for too long causes strain. Practise changes for 10 or 15 minutes, then rest, and do not tense your hand to go faster. Stop if you notice sharp pain, numbness or tingling.`,
        learningObjectives: [
          "Move fingers together and plan the next chord ahead",
          "Make at least 20 clean changes in one minute between two chords",
        ],
        searchPhrases: [
          "how to change guitar chords faster",
          "one minute chord change exercise guitar",
          "Em to Am chord change",
        ],
      },
      quest: {
        type: "practical",
        task: [
          "You need your tuned guitar, a metronome and a timer (a free offline metronome app and any clock or phone timer; no account or purchase). Spread the practice over as many days as you need, in sessions of 10 or 15 minutes, and rest whenever your hand feels tense.",
          "",
          "1. Part 1: do the one-minute change drill for three chord pairs: Em and Am, D and G, and G and C. For each pair, strum the first chord once, then the second once, and keep alternating for 60 seconds. Count in your head only the changes where every string of the chord rings clearly, and write the total down when the minute ends.",
          "2. Part 2: set the metronome to 60 BPM and play Em, C, G and D, one bar of 4 down strums on each, 4 times through, so that every new chord lands on beat 1.",
          "3. You have succeeded when you reach at least 20 clean changes in one minute for each of the 3 pairs and finish Part 2 with no late chord.",
        ].join("\n"),
      },
    },

    "tab-melody": {
      lesson: {
        body: `A melody is a line of single notes, and tab is the easiest way to read one. This Skill assumes standard tuning, so the open 1st string is E and the open 2nd string is B. On these two thin strings you need only six notes: the 1st string gives E open, F at the 1st fret and G at the 3rd fret, and the 2nd string gives B open, C at the 1st fret and D at the 3rd fret.

Here is the opening of Ode to Joy, a melody by Beethoven. Each number is one beat, played with alternate picking and starting with a downstroke.

\`\`\`text
e|--0--0--1--3--3--1--0--------------0--|
B|-----------------------3--1--1--3-----|
\`\`\`

Use the index finger for notes at the 1st fret and the ring finger for notes at the 3rd fret, and keep the other fingers hovering near the strings. Let each note ring until the next one sounds, and make every note the same length. Count 1, 2, 3, 4 as you play, so that the notes sit on the beat.

Worked example: read the first four columns. The top line shows 0, 0, 1, 3, so you pick the open 1st string twice, which is E and E, then press the 1st fret for F and the 3rd fret for G. The next columns show 3, 1 and 0 on the top line, which are G, F and E. Then the tab drops to the second line for 3, 1, 1, 3, which are D, C, C and D on the 2nd string. The last column goes back to the top line for an open E.

Safe practice: the move between the 1st and 3rd fret is a small stretch, so keep the wrist relaxed and let the hand move with the fingers instead of reaching. Start at 60 BPM, raise the tempo slowly and rest every 10 to 15 minutes. Stop if you feel pain, numbness or tingling.`,
        learningObjectives: [
          "Find notes on the 1st and 2nd strings in the first three frets",
          "Play a tab melody at a steady tempo with alternate picking",
        ],
        searchPhrases: [
          "easy guitar melody from tab for beginners",
          "Ode to Joy guitar tab",
          "notes on the first and second string guitar",
        ],
      },
      quest: {
        type: "practical",
        task: [
          "You need your tuned guitar, a pick and a metronome (a free offline metronome app or a ticking clock; no account or purchase).",
          "",
          "1. Play the 12-note Ode to Joy opening from the tab in the Lesson: E E F G, G F E D, C C D E, with one note per click and alternate picking from a downstroke. F and C are at the 1st fret, G and D at the 3rd fret, and E is the open 1st string.",
          "2. Play it 3 times in a row at 60 BPM with no wrong note and no pause between notes.",
          "3. Then play it once at 80 BPM.",
          "4. You have succeeded when all 4 runs are free of wrong notes and every note rings clearly.",
        ].join("\n"),
      },
    },
  },

  bossQuest: {
    questions: [
      q("boss-q1", "In standard tuning, which string is tuned to the note D?", [
        ["The 4th string, the third thickest", "In standard tuning the open strings from the 6th to the 1st are E, A, D, G, B and E, so D is the 4th string, the third thickest.", true],
        ["The 5th string", "That string is tuned to A."],
        ["The 3rd string", "That string is tuned to G."],
        ["The 2nd string", "That string is tuned to B."],
      ]),
      q("boss-q2", "A tuner shows that your 4th string is flat. What does the string need?", [
        ["A little more tension, so you should tighten the peg slowly", "A flat string is below the target pitch, and tension raises the pitch.", true],
        ["A little less tension, so you should loosen the peg", "Loosening a flat string would lower its pitch even more."],
        ["A new string right away, because flat strings are broken", "A flat string is only below pitch, so it needs tuning and not replacing."],
        ["Nothing, because chords hide small tuning errors", "An out-of-tune string makes every chord sound wrong."],
      ]),
      q("boss-q3", "A chord diagram shows an X above the 6th string. What does the X mean?", [
        ["Do not play that string when you strum", "An X takes the string out of the strum.", true],
        ["Play only that string", "An X removes a string from the strum rather than isolating it."],
        ["Play that string open", "An open string is shown with an O."],
        ["Press that string at the 1st fret", "Fretted notes are shown with dots, not an X."],
      ]),
      q("boss-q4", "Where should a fretting fingertip land to give a clean note?", [
        ["Close to the fret wire, on the headstock side of it", "This position needs only light pressure for a clear note.", true],
        ["Directly on top of the fret wire", "A finger on the metal gives a dull or buzzing sound."],
        ["Halfway between two frets, pressing as hard as possible", "That position needs far more pressure and tires the hand."],
        ["With the finger lying flat across several strings", "A flat finger mutes the neighbouring strings."],
      ]),
      q("boss-q5", "Which single change turns an open Em chord into an open E major chord?", [
        ["Adding the index finger on the 3rd string at the 1st fret", "This raises the 3rd string by a semitone, which makes the chord major.", true],
        ["Moving the whole shape up one fret", "That needs a barre and gives a different chord, F minor."],
        ["Adding the little finger on the 1st string at the 3rd fret", "That adds a G, which belongs to E minor, so the chord stays minor."],
        ["Adding the index finger on the 2nd string at the 1st fret", "That puts a C on the 2nd string, which is not in an E major chord."],
      ]),
      q("boss-q6", "A song is played at 120 BPM in 4/4 time. How long does one bar last?", [
        ["Two seconds", "A beat lasts half a second and a bar holds four beats.", true],
        ["Four seconds", "That would be the length of a bar at 60 BPM."],
        ["One second", "That would be the length of a bar at 240 BPM."],
        ["Half a second", "That is only the length of a single beat at this tempo."],
      ]),
      q("boss-q7", "While you play the strumming pattern D DU UDU, what should your strumming hand do on a count where no strum is played?", [
        ["Keep swinging in the same rhythm without touching the strings", "A continuous swing keeps the timing steady, and the missed strums come out naturally.", true],
        ["Stop moving until the next strum", "Stopping breaks the steady motion that keeps the rhythm even."],
        ["Strum twice as hard on the next beat", "Extra force does not fix timing and it tires the arm."],
        ["Rest the pick on the strings to mute them", "That would deaden the sound of the chord and interrupt the swing."],
      ]),
      q("boss-q8", "Which of these is the correct fingering for the open C major chord?", [
        ["Ring finger on the 5th string at the 3rd fret, middle finger on the 4th string at the 2nd fret, index finger on the 2nd string at the 1st fret", "This stretch leaves the 3rd and 1st strings open and gives the notes C, E, G, C and E.", true],
        ["Index finger on the 3rd string at the 2nd fret, middle finger on the 1st string at the 2nd fret, ring finger on the 2nd string at the 3rd fret", "This is the shape of the open D chord."],
        ["Middle finger on the 6th string at the 3rd fret, index finger on the 5th string at the 2nd fret, ring finger on the 1st string at the 3rd fret", "This is the shape of the open G chord."],
        ["Middle finger on the 5th string at the 2nd fret, ring finger on the 4th string at the 2nd fret", "This is the shape of the open Em chord, which has only two fingers."],
      ]),
      q("boss-q9", "Which habit helps you make a chord change without breaking the rhythm?", [
        ["Start moving the fingers early, so that they land together on beat 1 of the new bar", "Planning ahead lets the new chord arrive exactly on time.", true],
        ["Wait for beat 1 to arrive and then start searching for the new shape", "Searching after the beat has begun makes the new chord late."],
        ["Lift every finger high above the strings between chords", "A long trip for each finger costs time that the change does not have."],
        ["Look away from the neck and rely on speed alone", "Speed without accuracy leads to missed landings and buzzing notes."],
      ]),
      q("boss-q10", "In the Ode to Joy tab, the number 3 appears on the top line, which is the thinnest string. Which note is that?", [
        ["The note G", "The 3rd fret of the open E string is three semitones higher, which makes it G.", true],
        ["The note F", "F is at the 1st fret of that string."],
        ["The note E", "That note is the open string."],
        ["The note A", "That note is found farther up the neck, at the 5th fret."],
      ]),
    ],
    capstoneTask: [
      "You need your guitar, a tuner, a metronome and a timer (all free offline tools; no account or purchase). Rest whenever your hand feels tense, and stop for sharp pain, numbness or tingling.",
      "",
      "1. Sit with a relaxed posture and tune to standard tuning with the tuner, then check the 5th-fret matches.",
      "2. Part 1 (chords and strumming): before you start, check that each chord rings clearly by picking its strings one at a time. Then set the metronome to 70 BPM and play the progression Em, C, G, D, with one bar of 4 beats on each chord, using the strumming pattern D DU UDU. Play the 4-bar progression 4 times in a row, which is 16 bars and about 55 seconds, with each change landing on beat 1 and no pause longer than one beat.",
      "3. Rest for a minute, then Part 2 (melody): set the metronome to 60 BPM and play the Ode to Joy tab opening once from the tab, one note per click, with alternate picking.",
      "4. You have succeeded when you complete Part 1 with at most 2 chords that buzz or mute a string, and Part 2 with no wrong note.",
    ].join("\n"),
  },
};
