import type { Question, StarterTreeFile } from "./schemas";

// "Python Basics": the Beginner Python Starter Tree (10 Skills and a Boss Quest).
// All code targets current Python 3 (f-strings, ordered dicts, pathlib-free file
// handling). Links appear only in the `links` field and point at docs.python.org.

/** File-level metadata. The Starter Tree file schema itself carries no metadata. */
export const pythonBasicsMeta = {
  title: "Python Basics",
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

export const pythonBasics: StarterTreeFile = {
  outline: {
    skills: [
      {
        id: "running-python",
        name: "Running Python",
        description:
          "Run Python in the interactive prompt and as scripts, and print output.",
        learningObjectives: [
          "Run a script with the `python` command and use the interactive prompt",
          "Display values with `print()` and explain comments and indentation",
        ],
        tier: 1,
        questType: "knowledge",
        prerequisites: [],
      },
      {
        id: "variables-types",
        name: "Variables and Basic Types",
        description:
          "Store values in variables and work with numbers, text and booleans.",
        learningObjectives: [
          "Assign values to variables and name them well",
          "Use `int`, `float`, `str` and `bool` and the arithmetic operators",
        ],
        tier: 1,
        questType: "knowledge",
        prerequisites: ["running-python"],
      },
      {
        id: "strings",
        name: "Working with Strings",
        description: "Index, slice, transform and format text.",
        learningObjectives: [
          "Index and slice strings and call common string methods",
          "Build text with f-strings",
        ],
        tier: 1,
        questType: "knowledge",
        prerequisites: ["variables-types"],
      },
      {
        id: "conditionals",
        name: "Making Decisions",
        description: "Choose between actions with if, elif and else.",
        learningObjectives: [
          "Write conditions with comparison and logical operators",
          "Use `if`, `elif` and `else` and explain which values count as false",
        ],
        tier: 2,
        questType: "knowledge",
        prerequisites: ["variables-types"],
      },
      {
        id: "lists-and-tuples",
        name: "Lists and Tuples",
        description: "Keep ordered collections of values together.",
        learningObjectives: [
          "Create, index, slice and change lists",
          "Explain how tuples differ and unpack them",
        ],
        tier: 2,
        questType: "knowledge",
        prerequisites: ["strings"],
      },
      {
        id: "loops",
        name: "Loops",
        description: "Repeat code with for and while loops.",
        learningObjectives: [
          "Loop over sequences with `for` and over a count with `range()`",
          "Use `while`, `break`, `continue` and an accumulator",
        ],
        tier: 2,
        questType: "practical",
        prerequisites: ["conditionals", "lists-and-tuples"],
      },
      {
        id: "dicts-and-sets",
        name: "Dictionaries and Sets",
        description: "Look up values by key and keep collections of unique items.",
        learningObjectives: [
          "Create dictionaries and read, add and remove entries safely",
          "Use sets to hold unique values",
        ],
        tier: 2,
        questType: "knowledge",
        prerequisites: ["lists-and-tuples"],
      },
      {
        id: "functions",
        name: "Functions",
        description: "Package code into reusable, named blocks.",
        learningObjectives: [
          "Define functions with parameters, defaults and return values",
          "Explain local variables and avoid mutable default arguments",
        ],
        tier: 3,
        questType: "knowledge",
        prerequisites: ["loops"],
      },
      {
        id: "files-and-exceptions",
        name: "Files and Exceptions",
        description: "Read and write text files and handle errors gracefully.",
        learningObjectives: [
          "Open files with a `with` statement and choose the right mode",
          "Handle errors with `try`, `except`, `else` and `finally`",
        ],
        tier: 3,
        questType: "knowledge",
        prerequisites: ["functions", "dicts-and-sets"],
      },
      {
        id: "modules-and-packages",
        name: "Modules and Virtual Environments",
        description: "Reuse code with imports and keep project packages isolated.",
        learningObjectives: [
          "Import from the standard library and from your own modules",
          "Create a virtual environment and install packages with pip",
        ],
        tier: 3,
        questType: "practical",
        prerequisites: ["functions"],
      },
    ],
    bossQuests: [
      {
        name: "The Python Apprentice's Trial",
        description:
          "Prove you can combine the core Python building blocks to solve a small, real problem.",
      },
    ],
  },

  skills: {
    "running-python": {
      lesson: {
        body: `Python is a general-purpose programming language known for readable code. You run Python programs with the interpreter, a program that reads your code and carries out its instructions in order. Check your installation by typing \`python --version\` in a terminal (some systems use \`python3\` instead).

There are two common ways to run code. The interactive prompt, called the REPL, starts when you type \`python\` on its own. It evaluates each line you type and shows the result immediately, which is ideal for small experiments. A script is a text file ending in \`.py\`. You run it with \`python\` followed by the file name, and the interpreter executes it from top to bottom.

The built-in \`print()\` function displays values on screen. Anything after a \`#\` on a line is a comment, unless the \`#\` is inside quotes, and Python ignores it; comments explain your intent to human readers. Python uses indentation, not braces, to group code, so spacing matters. Code that Python cannot understand raises a \`SyntaxError\`. Python checks a whole script before running it, so a \`SyntaxError\` on any line means no line runs at all; the message names the line to inspect first.

Worked example: create a file named \`hello.py\` containing:

\`\`\`python
# Greet the learner
name = "Ada"
print("Hello,", name)
print(2 + 3)
\`\`\`

Run it with \`python hello.py\`. The output is:

\`\`\`text
Hello, Ada
5
\`\`\`

The comment line produces no output. Try changing the name and running the file again to see the output change. Each run starts fresh, so nothing is remembered between runs.`,
        learningObjectives: [
          "Run a script with the `python` command and use the interactive prompt",
          "Display values with `print()` and explain comments and indentation",
        ],
        searchPhrases: [
          "how to run a python script",
          "python repl vs script",
          "python print function",
        ],
      },
      quest: {
        type: "knowledge",
        questions: [
          q("running-python-q1", "Which terminal command runs a script saved as `hello.py`?", [
            ["`python hello.py`", "The interpreter's name comes first, followed by the file it should execute.", true],
            ["`run hello.py`", "Python provides no command with this name for launching scripts."],
            ["`hello.py --python`", "Anything after the file name is handed to your program, and the interpreter's name must come first."],
            ["`print hello.py`","The print function is used inside Python code and does not launch files."],
          ]),
          q("running-python-q2", "What does the interactive prompt (REPL) do?", [
            ["Evaluates each line as you type it and shows the result straight away", "It reads one entry at a time and responds immediately.", true],
            ["Turns your whole project into a standalone program file", "Starting the prompt builds nothing and produces no program file."],
            ["Only runs files that already exist on disk", "It takes typed input rather than reading a saved file."],
            ["Installs extra packages that your code needs", "Installing packages is a job for a separate tool called pip."],
          ]),
          q("running-python-q3", "What does Python do with the text after a `#` on a line?", [
            ["Ignores it, because it is a comment", "Comments exist only for human readers of the code.", true],
            ["Prints it on the screen", "Showing text needs the print() function; comments never produce output."],
            ["Reports it as an error", "Comments are a normal feature of the language and cause no problems."],
            ["Executes it as a second statement", "A comment is never executed as code."],
          ]),
          q("running-python-q4", "How does Python group the statements that belong inside an if statement or a function?", [
            ["By consistent indentation", "The leading spaces on each line show which block it belongs to.", true],
            ["With curly braces around the block", "Curly braces are used for dictionaries and sets, not for marking blocks."],
            ["With begin and end keywords", "Python has no keywords of this kind for blocks."],
            ["With a semicolon after each line", "Semicolons only separate statements on one line and never form blocks."],
          ]),
          q("running-python-q5", "What does `print(2 + 3)` display?", [
            ["`5`", "The expression is evaluated first, and print() shows the resulting value.", true],
            ["`23`", "With integers the plus sign adds the values; only text values are joined end to end."],
            ["`2 + 3`","print() shows the value of an expression, not the expression as written."],
            ["Nothing, because print needs quotes", "Quotes are only needed for text; a numeric expression is evaluated and shown."],
          ]),
        ],
      },
    },

    "variables-types": {
      lesson: {
        body: `A variable is a name that refers to a value. You create one by assignment with the equals sign, as in \`age = 30\`. Names may contain letters, digits and underscores, cannot start with a digit, and are case-sensitive, so \`score\` and \`Score\` are different names. By convention Python names use lowercase words joined by underscores, such as \`total_price\`.

Every value has a type. The four basic ones are \`int\` for whole numbers, \`float\` for numbers with a decimal point, \`str\` for text, and \`bool\` for the values \`True\` and \`False\`. The built-in \`type()\` function reports a value's type. Python is dynamically typed: a variable has no fixed type, and the same name can later refer to a value of a different type.

Arithmetic uses \`+\`, \`-\`, \`*\` and \`**\` for powers. The \`/\` operator always returns a float, so \`7 / 2\` gives \`3.5\`. The \`//\` operator performs floor division, giving \`3\`, and \`%\` gives the remainder, \`1\`. Mixing an \`int\` and a \`float\` produces a \`float\`. Combining text and a number with \`+\` raises a \`TypeError\`, so convert first with \`str()\` or \`int()\`. The built-in \`input()\` shows a prompt, waits for the user to type a line and returns it as a \`str\`, so convert it with \`int()\` before doing arithmetic.

Worked example:

\`\`\`python
price = 4
quantity = 3
total = price * quantity
print(total)                 # 12
print(type(total))           # <class 'int'>
print(7 / 2, 7 // 2, 7 % 2)  # 3.5 3 1
\`\`\`

Here \`total\` is an \`int\` because both operands are ints. If you wrote \`price = 4.5\`, then \`total\` would become a \`float\` with the value \`13.5\`.`,
        learningObjectives: [
          "Assign values to variables and name them well",
          "Use `int`, `float`, `str` and `bool` and the arithmetic operators",
        ],
        searchPhrases: [
          "python variables and data types",
          "python division vs floor division",
          "python naming conventions",
        ],
      },
      quest: {
        type: "knowledge",
        questions: [
          q("variables-types-q1", "Which line creates a variable named `count` that holds the whole number 10?", [
            ["`count = 10`", "The name goes on the left and the value on the right of the equals sign.", true],
            ["`10 = count`", "A number cannot be assigned to, so the name has to be on the left."],
            ["`int count = 10`", "Python does not put a type word in front of the name when assigning."],
            ["`let count = 10`","The let keyword belongs to other languages; Python assigns directly."],
          ]),
          q("variables-types-q2", "What is the value of `7 / 2` in Python 3?", [
            ["`3.5`", "The single slash performs true division and always returns a float.", true],
            ["`3`", "That is what floor division with a double slash gives; a single slash keeps the fraction."],
            ["`4`", "Python does not round the result of the single slash operator."],
            ["An error", "Dividing one int by another is allowed and gives a float."],
          ]),
          q("variables-types-q3", "What does `type(3.0)` report?", [
            ["`<class 'float'>`", "A number written with a decimal point is a float.", true],
            ["`<class 'int'>`", "A number written with a decimal point is not an int, even if its fractional part is zero."],
            ["`<class 'str'>`", "Without quotes the value is a number, not text."],
            ["`<class 'bool'>`","Booleans are limited to the two values True and False."],
          ]),
          q("variables-types-q4", 'What happens when Python runs `print("Age: " + 30)`?', [
            ["It raises a `TypeError`, because text and an `int` cannot be added", "The plus sign cannot combine a str with an int.", true],
            ["It prints `Age: 30`", "Python does not convert numbers to text automatically for the plus sign."],
            ["It raises a `SyntaxError` before anything runs", "The line is valid syntax; the problem only appears when the values are combined."],
            ["It prints `Age:` and then `30` on a new line","The plus sign never inserts a line break, and here it cannot combine the values at all."],
          ]),
          q("variables-types-q5", "Which statement about Python variables is true?", [
            ["A variable can later refer to a value of a different type", "Python is dynamically typed, so the name is not tied to one type.", true],
            ["A variable must be declared with a type before it is used", "Assigning a value is enough to create the name."],
            ["The names `total` and `Total` refer to the same variable", "Python treats upper and lower case letters as different in names."],
            ["A variable name may start with a digit", "Names must begin with a letter or an underscore."],
          ]),
        ],
      },
    },

    strings: {
      lesson: {
        body: `A string is a sequence of characters written inside single or double quotes, such as \`'cat'\` or \`"cat"\`. Triple quotes allow text across several lines. Strings are immutable: you cannot change a character in place, but you can build a new string.

Each character has an index starting at 0, and negative indexes count from the end. For \`word = "python"\`, \`word[0]\` is \`"p"\` and \`word[-1]\` is \`"n"\`. A slice such as \`word[1:4]\` returns the characters from index 1 up to but not including index 4, so it gives \`"yth"\`. The built-in \`len()\` returns the number of characters.

Common methods return new strings: \`upper()\`, \`lower()\`, \`strip()\` to remove surrounding whitespace, \`replace(old, new)\`, and \`split()\` to break text into a list of words, or into pieces at a separator you pass, so \`"a-b-c".split("-")\` gives \`["a", "b", "c"]\`. The \`in\` operator tests whether one string appears inside another. The \`+\` operator joins strings and \`*\` repeats them.

The clearest way to insert values into text is an f-string. Put the letter \`f\` before the opening quote and write expressions inside braces. A format specifier after a colon controls display, so \`{price:.2f}\` shows two decimal places.

Worked example:

\`\`\`python
name = "  ada lovelace "
clean = name.strip().title()
print(clean)               # Ada Lovelace
print(len(clean))          # 12
print(clean[0:3])          # Ada
score = 9.5
print(f"{clean} scored {score:.1f}")
\`\`\`

The last line prints: Ada Lovelace scored 9.5. Notice that \`name\` itself never changed, because every method returned a new string.`,
        learningObjectives: [
          "Index and slice strings and call common string methods",
          "Build text with f-strings",
        ],
        searchPhrases: [
          "python string slicing",
          "python f-string format",
          "python string methods",
        ],
      },
      quest: {
        type: "knowledge",
        questions: [
          q("strings-q1", 'If `word = "python"`, what is `word[1:4]`?', [
            ["`yth`", "The slice starts at index 1 and stops just before index 4.", true],
            ["`pyth`", "A slice begins at the first index given, which skips the first character."],
            ["`ytho`", "The stop index is excluded, so one character fewer is returned."],
            ["`tho`", "Counting starts at zero, so the slice begins one place earlier."],
          ]),
          q("strings-q2", "Which expression gives the last character of a string `s`?", [
            ["`s[-1]`", "A negative index counts backwards from the end of the string.", true],
            ["`s[last]`", "No name called last exists, and an index must be an integer."],
            ["`s[len(s)]`", "Valid indexes stop one before the length, so this raises an IndexError."],
            ["`s[0]`", "Index zero is the first character."],
          ]),
          q("strings-q3", 'After the two lines `name = "dog"` and `name.upper()`, what does `print(name)` show?', [
            ["`dog`", "The method returns a new string and strings are immutable, so the variable is unchanged.", true],
            ["The text in capital letters", "The result of the method call was never stored, so the variable still holds the original text."],
            ["The text with only its first letter in capitals", "No method here capitalizes only the first letter, and the variable was not reassigned anyway."],
            ["An error, because strings cannot be changed", "Calling a method that returns a new string is allowed; only assigning to one character raises an error."],
          ]),
          q("strings-q4", 'What does `f"{price:.2f}"` show when `price` is `3.14159`?', [
            ["`3.14`", "The format .2f rounds to two digits after the decimal point.", true],
            ["`3.1`", "The 2 in the format asks for two decimal places, not one."],
            ["`3.15`", "Rounding looks at the digit after the second decimal place, and that digit is small."],
            ["`3.14159`", "The format specifier limits how many decimal digits are displayed."],
          ]),
          q("strings-q5", 'Which call turns the text "red,green" into the list ["red", "green"]?', [
            ['`"red,green".split(",")`', "split() breaks a string apart at each separator and returns a list.", true],
            ['`"red,green".join(",")`',"join() builds one string from many pieces; it does not break a string apart."],
            ['`"red,green".strip(",")`',"strip() removes characters from the two ends only and returns a string, not a list."],
            ['`"red,green".replace(",")`',"replace() needs both the old and the new text, and it returns a string."],
          ]),
        ],
      },
    },

    conditionals: {
      lesson: {
        body: `Programs make decisions with \`if\` statements. An \`if\` statement tests a condition, an expression that counts as true or false, and runs its indented block only when the condition holds. Optional \`elif\` branches test further conditions in order, and an optional \`else\` branch runs when nothing above matched. Only the first matching branch runs.

Conditions often use comparison operators: \`==\` for equality, \`!=\` for inequality, and \`<\`, \`<=\`, \`>\` and \`>=\`. Be careful: a single \`=\` assigns a value, while \`==\` compares. Combine conditions with \`and\`, \`or\` and \`not\`. Python also lets you chain comparisons, so \`0 < x < 10\` is valid and means \`x\` is between 0 and 10.

Python treats some values as false in a condition: \`False\`, \`None\`, zero, and empty collections such as an empty string or an empty list. Almost everything else counts as true. This allows tidy tests such as \`if name:\` to check that text is not empty. Compare with \`None\` using \`is\`, as in \`if value is None\`.

Remember the colon at the end of each \`if\`, \`elif\` and \`else\` line, and indent the block beneath it consistently, using four spaces.

Worked example:

\`\`\`python
temperature = 22
if temperature < 10:
    print("Wear a coat")
elif temperature < 20:
    print("Wear a jacket")
else:
    print("T-shirt weather")
\`\`\`

With temperature set to 22, neither test passes, so the \`else\` branch prints T-shirt weather. If \`temperature\` were 15, only the \`elif\` branch would run.`,
        learningObjectives: [
          "Write conditions with comparison and logical operators",
          "Use `if`, `elif` and `else` and explain which values count as false",
        ],
        searchPhrases: [
          "python if elif else",
          "python truthy and falsy values",
          "python comparison operators",
        ],
      },
      quest: {
        type: "knowledge",
        questions: [
          q("conditionals-q1", "Which operator tests whether two values are equal?", [
            ["`==`", "The double equals sign compares two values and gives a boolean result.", true],
            ["`=`", "A single equals sign assigns a value to a name."],
            ["`!=`", "This tests for inequality instead."],
            ["`=>`", "Python has no operator spelled like this; greater-or-equal is written the other way round."],
          ]),
          q("conditionals-q2", 'With `x = 15`, which part of the chain "if x < 10 ... elif x < 20 ... else ..." runs?', [
            ["Only the `elif` branch", "The first test fails and the second passes, so the chain stops there.", true],
            ["Only the `if` branch", "The first test asks whether x is below ten, and 15 is not."],
            ["Only the `else` branch", "That branch runs only when every earlier test fails, and the second test passes."],
            ["Both the `elif` and `else` branches", "One branch runs per pass through a chain, so the final branch is skipped here."],
          ]),
          q("conditionals-q3", "Which value counts as false in an if condition?", [
            ["An empty list", "Empty collections are treated as false.", true],
            ['The string "False"', "Any text that is not empty counts as true, whatever the words say."],
            ["The number `-1`", "Among numbers only zero is false; every other number counts as true."],
            ["A list holding a single zero", "A list is false only when it has no items, regardless of what the items are."],
          ]),
          q("conditionals-q4", "Which condition checks that `x` is between 1 and 10, including both ends?", [
            ["`1 <= x <= 10`", "Python chains the two comparisons, and both must hold.", true],
            ["`1 <= x or x <= 10`", "With or, every number passes, because each one satisfies at least one of the two tests."],
            ["`1 <= x and 10`", "The right side of and is just a number that always counts as true, so nothing limits x from above."],
            ["`x in 1 to 10`", "Python has no such syntax; a range check is written with comparison operators."],
          ]),
          q("conditionals-q5", "How should you test whether a variable named `result` holds `None`?", [
            ["`if result is None:`", "The is operator checks identity, which is the recommended way to test for None.", true],
            ["`if result = None:`", "A single equals sign assigns a value and is not valid as a test here."],
            ["`if result is nothing:`", "Python has no built-in name called nothing."],
            ["`if None in result:`", "That asks whether None is an item inside a collection, which is a different question."],
          ]),
        ],
      },
    },

    "lists-and-tuples": {
      lesson: {
        body: `A list holds an ordered collection of values in square brackets, such as \`scores = [90, 72, 85]\`. Lists can mix types and are mutable, meaning you can change them after creation. Indexing and slicing work as they do for strings, so \`scores[0]\` is 90 and \`scores[-1]\` is 85.

Useful list operations include \`append(x)\` to add an item at the end, \`insert(i, x)\` to add at a position, \`remove(x)\` to delete the first matching value, \`pop()\` to remove and return the last item, and \`sort()\` to order the list in place. The built-in \`sorted()\` returns a new sorted list and leaves the original alone. The \`len()\` function gives the length, and the \`in\` operator tests membership.

A tuple looks similar but uses parentheses, as in \`point = (3, 4)\`. Tuples are immutable, so you cannot add, remove or replace items. Use them for fixed groups of related values. Tuple unpacking assigns each item to a name: \`x, y = point\`.

Be careful with copies. Writing \`b = a\` does not copy a list; both names refer to the same list, so a change made through one shows up through the other. Make an independent copy with \`a.copy()\` or \`a[:]\`.

Worked example:

\`\`\`python
scores = [90, 72]
scores.append(85)
scores.sort()
print(scores)         # [72, 85, 90]
print(scores[-1])     # 90
point = (3, 4)
x, y = point
print(x + y)          # 7
\`\`\`

The list grows by one item and is sorted ascending, and the tuple is unpacked into two variables.`,
        learningObjectives: [
          "Create, index, slice and change lists",
          "Explain how tuples differ and unpack them",
        ],
        searchPhrases: [
          "python list methods",
          "python list vs tuple",
          "python copy a list",
        ],
      },
      quest: {
        type: "knowledge",
        questions: [
          q("lists-and-tuples-q1", "If `scores = [90, 72, 85]`, what is `scores[-1]`?", [
            ["`85`", "A negative index counts from the end, so minus one is the last item.", true],
            ["`90`", "Index zero is the first item; negative indexes count from the end instead."],
            ["`72`", "That item is in the middle, at index one."],
            ["An `IndexError`", "Negative indexes are valid and count backwards from the end."],
          ]),
          q("lists-and-tuples-q2", "Which method adds one item to the end of a list?", [
            ["`append()`", "It places the new item after the existing ones.", true],
            ["`add()`", "Sets have a method with this name, but lists do not."],
            ["`push()`", "Lists have no method with this name."],
            ["`insert()`", "It needs a position as its first argument and places items at a chosen index."],
          ]),
          q("lists-and-tuples-q3", "What is the main difference between a list and a tuple?", [
            ["A list can be changed after creation, but a tuple cannot", "Lists are mutable and tuples are immutable.", true],
            ["A list can hold only one type of value, but a tuple can hold several", "Lists can mix types freely."],
            ["A tuple is written with square brackets, and a list with parentheses", "Square brackets create lists, and parentheses are the usual way to write tuples."],
            ["A tuple keeps its items in order, but a list does not", "Both are ordered sequences."],
          ]),
          q("lists-and-tuples-q4", "After `a = [1, 2]`, then `b = a`, then `b.append(3)`, what does `a` contain?", [
            ["`[1, 2, 3]`", "Both names refer to one list, so a change through b is visible through a.", true],
            ["`[1, 2]`", "Assignment copies the reference, not the list, so both names see the change."],
            ["`[3]`", "The new item is added to the existing contents rather than replacing them."],
            ["`[1, 2, 3, 3]`", "The append call runs once, so the new item appears once."],
          ]),
          q("lists-and-tuples-q5", "What does the statement `x, y = (3, 4)` do?", [
            ["Assigns 3 to `x` and 4 to `y`", "Unpacking matches items to names from left to right.", true],
            ["Assigns 4 to `x` and 3 to `y`", "Items are matched to names in order, starting from the left."],
            ["Raises an error because tuples are immutable", "Unpacking only reads the items, so immutability is not a problem."],
            ["Stores both numbers in x and leaves y empty", "Each name receives its own single item."],
          ]),
        ],
      },
    },

    loops: {
      lesson: {
        body: `Loops repeat code. A \`for\` loop visits each item of a sequence, such as a list, a string or a range. The loop variable takes each value in turn, and the indented block runs once per item. The built-in \`range(n)\` produces the whole numbers from 0 up to but not including \`n\`, and \`range(start, stop)\` begins at \`start\`.

A \`while\` loop repeats as long as its condition stays true. You must make sure something inside the block eventually makes the condition false, otherwise the loop runs forever. If that happens, press Ctrl+C to interrupt the program.

Two statements adjust a loop. The \`break\` statement exits the loop immediately, and \`continue\` skips to the next iteration. A common pattern is the accumulator: create a variable before the loop, such as \`total = 0\`, and update it inside the loop. When you need both the position and the value, use \`enumerate()\`, which yields pairs of index and item.

Avoid changing a list's length while looping over that same list, because items can be skipped. Loop over a copy or build a new list instead.

Worked example:

\`\`\`python
prices = [4, 7, 9]
total = 0
for price in prices:
    total += price
print(total)          # 20

for index, price in enumerate(prices, start=1):
    print(index, price)
\`\`\`

The first loop prints 20. The second prints 1 4, then 2 7, then 3 9, numbering the items from 1.`,
        learningObjectives: [
          "Loop over sequences with `for` and over a count with `range()`",
          "Use `while`, `break`, `continue` and an accumulator",
        ],
        searchPhrases: [
          "python for loop range",
          "python while loop break continue",
          "python enumerate",
        ],
      },
      quest: {
        type: "practical",
        task: [
          "1. Write a program that keeps a list of at least six whole numbers.",
          "2. Use a `for` loop with an accumulator to print their total, and a second loop with `enumerate()` that prints each number with its position starting at 1.",
          "3. Next, use a `for` loop over `range(1, 6)` to print the squares of 1 to 5.",
          "4. Then write a `while` loop that starts at 10 and counts down: lower the counter before any `continue` so the loop cannot run forever, use `continue` to skip the even numbers, and use `break` to stop as soon as the value reaches 3, before printing it, so this loop prints 9, 7 and 5.",
          "5. Before you run it, write down the output you expect for the whole program.",
          "6. Run the program and compare its output with what you wrote down.",
        ].join("\n"),
      },
    },

    "dicts-and-sets": {
      lesson: {
        body: `A dictionary stores key-value pairs in curly braces, such as \`ages = {"Ada": 36, "Linus": 28}\`. You look up a value by its key with square brackets: \`ages["Ada"]\` gives 36. Keys must be unique and hashable, which in practice means immutable values such as strings, numbers and tuples. Since Python 3.7, dictionaries remember the order in which keys were inserted.

Assign to a key to add or update an entry. Looking up a missing key with square brackets raises a \`KeyError\`. The \`get()\` method returns \`None\`, or a default you supply, instead: \`ages.get("Bo", 0)\`. A \`for\` loop repeats its indented block once for each item, so \`for key in ages:\` runs once per key, and \`for name, age in ages.items():\` receives each key and value together. The Loops Skill covers \`for\` loops in full. The \`in\` operator tests for a key, not a value. Use \`del\` or \`pop()\` to remove an entry.

A set holds unique values with no duplicates and no meaningful order. Create one with curly braces around items, as in \`{1, 2, 3}\`, or with \`set()\`. An empty pair of braces makes an empty dictionary, so write \`set()\` for an empty set. Sets support fast membership tests and operations such as union with \`|\` and intersection with \`&\`. Converting a list to a set is a quick way to remove duplicates.

Worked example:

\`\`\`python
words = ["a", "b", "a", "c", "a"]
counts = {}
for word in words:
    counts[word] = counts.get(word, 0) + 1
print(counts)         # {'a': 3, 'b': 1, 'c': 1}
print(set(words))     # unique items; order may vary
\`\`\`

The loop counts how often each word appears, using \`get()\` so the first sighting starts from zero.`,
        learningObjectives: [
          "Create dictionaries and read, add and remove entries safely",
          "Use sets to hold unique values",
        ],
        searchPhrases: [
          "python dictionary tutorial",
          "python dict get vs brackets",
          "python set remove duplicates",
        ],
      },
      quest: {
        type: "knowledge",
        questions: [
          q("dicts-and-sets-q1", 'If `ages = {"Ada": 36}`, what does `ages["Bo"]` do?', [
            ["Raises a `KeyError`", "Square brackets raise an error when the key is missing.", true],
            ["Returns `None`", "The get() method does that for a missing key; square brackets do not."],
            ["Returns zero", "Python never invents a default value for a missing key."],
            ["Adds `Bo` with an empty value", "Reading a key never modifies the dictionary."],
          ]),
          q("dicts-and-sets-q2", "Which call returns 0, instead of raising an error, when the key `k` is missing from the dictionary `d`?", [
            ["`d.get(k, 0)`", "The second argument of get() is the value to return for a missing key.", true],
            ["`d[k, 0]`", "Square brackets take a single key; this looks up a tuple key and raises a KeyError."],
            ["`d.find(k, 0)`", "Dictionaries have no method called find."],
            ["`d.pop(k)`", "Without a default, pop() raises a KeyError for a missing key, and it removes entries as well."],
          ]),
          q("dicts-and-sets-q3", "What does the expression `{}` create?", [
            ["An empty dictionary", "Empty curly braces are a dictionary, not a set.", true],
            ["An empty set", "Sets need the set() call when empty, because plain braces mean something else."],
            ["An empty list", "Lists are written with square brackets."],
            ["An empty tuple", "Tuples are written with parentheses."],
          ]),
          q("dicts-and-sets-q4", "What does `set([1, 2, 2, 3, 3, 3])` produce?", [
            ["A set containing 1, 2 and 3 once each", "A set never stores the same value twice.", true],
            ["A set containing six values", "Duplicates are dropped, so the set is smaller than the list."],
            ["A set containing 1, 2, 2, 3, 3 and 3", "Repeated values are stored only once in a set."],
            ["A dictionary that counts each value", "The set() call builds a set, not a dictionary of counts."],
          ]),
          q("dicts-and-sets-q5", 'If `ages` is a dictionary, what does the test `"Ada" in ages` check?', [
            ['Whether `"Ada"` is one of the keys', "Membership tests on a dictionary look at its keys.", true],
            ['Whether `"Ada"` is one of the values', "The in operator ignores values; the values() method is needed to search them."],
            ['Whether `"Ada"` appears inside the text of any key',"Dictionary membership matches whole keys, not pieces of text."],
            ["Nothing, because in only works inside for loops", "The in operator is also an ordinary test that gives a boolean result."],
          ]),
        ],
      },
    },

    functions: {
      lesson: {
        body: `A function is a named, reusable block of code. You define one with \`def\`, a name, parentheses holding parameters, and a colon; the indented body follows. The \`return\` statement ends the function immediately and sends a value back to the caller; a function may contain several \`return\` statements, but only one runs per call. A function that reaches its end without \`return\` gives back \`None\`. Calling a function with arguments fills its parameters in order, or by name using keyword arguments.

Parameters may have default values, as in \`def greet(name, greeting="Hello")\`. Parameters with defaults must come after those without. Avoid mutable defaults such as an empty list, because the same list is shared by every call; use \`None\` as the default and create the list inside the function.

Variables created inside a function are local and disappear when it finishes. A function can read a global variable, but assigning to a name inside the function creates a new local name unless you declare it \`global\`, which is best avoided. Prefer passing values in as parameters and returning results.

Write a short docstring, a string placed first in the body, to describe what the function does. Small functions with one clear purpose are easier to test and reuse.

Worked example:

\`\`\`python
def greet(name, greeting="Hello"):
    """Return a greeting for name."""
    return f"{greeting}, {name}!"

def average(numbers):
    return sum(numbers) / len(numbers)

print(greet("Ada"))                      # Hello, Ada!
print(greet("Ada", greeting="Welcome"))  # Welcome, Ada!
print(average([4, 8, 9]))                # 7.0
\`\`\`

Each function does one job and returns its result instead of printing it.`,
        learningObjectives: [
          "Define functions with parameters, defaults and return values",
          "Explain local variables and avoid mutable default arguments",
        ],
        searchPhrases: [
          "python define a function",
          "python default arguments mutable",
          "python return vs print",
        ],
      },
      quest: {
        type: "knowledge",
        questions: [
          q("functions-q1", "What does a function return if it has no `return` statement?", [
            ["`None`", "Reaching the end of the body hands back the special value None.", true],
            ["Zero", "Python gives back no number by default."],
            ["An empty string", "No text is produced automatically."],
            ["It raises an error when called", "Calling such a function is fine; it simply gives back a special value."],
          ]),
          q("functions-q2", "Which line correctly starts the definition of a function named `add` that takes two parameters?", [
            ["`def add(a, b):`", "The def keyword, the name, the parameters and a final colon.", true],
            ["`function add(a, b):`", "That keyword belongs to other languages; Python uses a shorter word."],
            ["`def add(a, b)`", "Every definition line must end with a colon."],
            ["`define add(a, b):`", "Python has no keyword spelled like this; the real one is shorter."],
          ]),
          q("functions-q3", "What is the problem with the definition `def add_item(item, items=[]):`?", [
            ["The default list is created once and shared by every call that omits it", "Mutable defaults keep their contents between calls.", true],
            ["Default values are not allowed in function definitions", "Defaults are allowed and widely used."],
            ["The name `items` is a reserved word", "It is an ordinary name; the trouble lies elsewhere."],
            ["The list is deleted after the first call", "The default list lives on between calls, so it is never deleted."],
          ]),
          q("functions-q4", "A script sets `x = 1` at the top level. A function `f` contains the line `x = 2` and no `global` statement, and `f()` is then called. What does `print(x)` show at the top level afterwards?", [
            ["`1`", "The assignment inside the function creates a separate local name.", true],
            ["`2`", "The assignment inside the function affects only a local name."],
            ["Nothing, because x was deleted", "Nothing removes the top-level variable."],
            ["An error, because `x` is defined twice", "The same name may exist in different scopes without any conflict."],
          ]),
          q("functions-q5", "Which statement about `return` is true?", [
            ["It ends the function immediately and sends a value back to the caller", "Nothing after it in that call is executed.", true],
            ["It prints the value on the screen", "Printing needs print(); return only hands the value back."],
            ["It can be used only once in a function", "A function may contain several return statements, although only one runs per call."],
            ["It is required at the end of every function", "Functions without it still work."],
          ]),
        ],
      },
    },

    "files-and-exceptions": {
      lesson: {
        body: `Programs read and write files, and things sometimes go wrong. Use the \`with\` statement to open a file, because it closes the file automatically, even if an error occurs. The built-in \`open()\` takes a path and a mode: \`"r"\` reads (the default), \`"w"\` writes and replaces existing content, and \`"a"\` appends. For text, pass \`encoding="utf-8"\` to get predictable behavior on every system. Iterating over a file object yields one line at a time, and \`read()\` returns the entire contents as a string.

When Python cannot continue, it raises an exception, such as \`FileNotFoundError\` for a missing file, \`ValueError\` when \`int("abc")\` gets text that is not a whole number, or \`ZeroDivisionError\` for division by zero. An unhandled exception stops the program and prints a traceback; read it from the bottom up, because the last line names the error. Handle expected problems with \`try\` and \`except\`. Code in the \`try\` block runs normally, and if an exception occurs, the matching \`except\` block runs. An optional \`else\` block runs when no exception occurred, and \`finally\` always runs.

Catch specific exceptions rather than using a bare \`except\`, which hides mistakes. Use \`raise\` to signal your own error, such as \`raise ValueError("age must be positive")\`.

Worked example:

\`\`\`python
try:
    with open("notes.txt", encoding="utf-8") as f:
        for line in f:
            print(line.strip())
except FileNotFoundError:
    print("notes.txt does not exist yet")
\`\`\`

If \`notes.txt\` exists, its lines are printed. If not, the \`except\` block prints a friendly message instead of crashing the program.`,
        learningObjectives: [
          "Open files with a `with` statement and choose the right mode",
          "Handle errors with `try`, `except`, `else` and `finally`",
        ],
        searchPhrases: [
          "python read and write files",
          "python try except example",
          "python with open statement",
        ],
      },
      quest: {
        type: "knowledge",
        questions: [
          q("files-and-exceptions-q1", "Why is the `with` statement the preferred way to open a file?", [
            ["It closes the file automatically, even if an error occurs", "Cleanup happens whether the block ends normally or not.", true],
            ["It makes reading the file much faster", "It affects cleanup only, not speed."],
            ["It creates the file if it is missing when reading", "Reading needs a file that already exists."],
            ["It lets several programs write to the file at once", "It offers no sharing between programs."],
          ]),
          q("files-and-exceptions-q2", "Which mode opens a file for writing and erases any existing content?", [
            ['`"w"`', "Write mode starts from an empty file each time it is opened.", true],
            ['`"r"`', "Read mode never changes a file."],
            ['`"a"`', "Append mode keeps what is already there and adds new text at the end."],
            ['`"x"`',"Exclusive mode refuses to open a file that already exists instead of erasing it."],
          ]),
          q("files-and-exceptions-q3", "What happens when an exception is raised and no `except` clause matches it?", [
            ["The program stops and Python prints a traceback", "An unhandled exception ends the program with a report of where it happened.", true],
            ["The exception is ignored and the program carries on", "Errors are never silently ignored by default."],
            ["Python retries the try block until it works", "There is no automatic retrying."],
            ["The program continues with the next statement after the try statement", "The error keeps travelling upwards instead of resuming at that point."],
          ]),
          q("files-and-exceptions-q4", "When `int(text)` may fail on user input, what is the best way to handle it?", [
            ["Wrap the call in `try` and catch `ValueError`", "It targets exactly the error that a bad number produces.", true],
            ["Wrap the call in `try` with a bare `except` that does nothing", "A bare except hides every kind of error, including bugs, so mistakes go unnoticed."],
            ["Catch `FileNotFoundError` instead", "That error concerns missing files, which has no part in this conversion."],
            ["Use a `finally` block in place of an `except` block", "A finally block runs cleanup but does not catch the exception."],
          ]),
          q("files-and-exceptions-q5", "When does the `else` block of a `try` statement run?", [
            ["When the try block finished without raising an exception", "It is for code that should run only after a clean try block.", true],
            ["When an exception was raised", "That is the moment an except block runs."],
            ["Always, whether or not an error occurred", "That describes the finally block instead."],
            ["Only after an except block has run", "It is skipped whenever an except block handled an error."],
          ]),
        ],
      },
    },

    "modules-and-packages": {
      lesson: {
        body: `A module is a Python file whose names you can reuse in other files. Use \`import\` to load one. The standard library, which comes with Python, includes modules such as \`math\`, \`random\`, \`datetime\`, \`json\` and \`pathlib\`. Write \`import math\` and call \`math.sqrt(16)\`, or write \`from math import sqrt\` and call \`sqrt(16)\` directly. Avoid \`from module import *\`, which hides where names come from. You can rename on import, as in \`import datetime as dt\`.

Your own file \`helpers.py\` becomes a module named \`helpers\`, so another file in the same folder can write \`import helpers\`. Code that should run only when a file is executed directly goes under \`if __name__ == "__main__":\`, because \`__name__\` equals \`"__main__"\` only for the file you launched. Do not name your file after a standard module, such as \`random.py\`, because it can shadow the real one.

A package is a folder of modules. Third-party packages are installed with pip, the package installer, from the Python Package Index. Install them into a virtual environment, an isolated folder of packages for one project, so projects do not conflict. Create one with \`python -m venv .venv\`, then activate it: on Windows run \`.venv\\Scripts\\activate\`, and on macOS or Linux run \`source .venv/bin/activate\`. Your prompt then starts with \`(.venv)\`. Finally, run \`python -m pip install\` followed by a package name.

Worked example:

\`\`\`python
import math
from random import randint

print(math.sqrt(16))   # 4.0
print(randint(1, 6))   # a whole number from 1 to 6

if __name__ == "__main__":
    print("Running directly")
\`\`\`

The first print shows 4.0, and the second varies on each run.`,
        learningObjectives: [
          "Import from the standard library and from your own modules",
          "Create a virtual environment and install packages with pip",
        ],
        searchPhrases: [
          "python import module",
          "python if name equals main",
          "python venv and pip",
        ],
      },
      quest: {
        type: "practical",
        task: [
          "1. Create a file named `helpers.py` that defines a function `shout(text)` returning the text in upper case followed by an exclamation mark.",
          "2. In a second file named `main.py`, import `helpers`, use `math.sqrt` and `random.randint` from the standard library, and print a message built with `shout()`.",
          "3. Put the code that runs the program under an `if __name__ == \"__main__\":` guard, then check that `python main.py` prints your message while `import main` in the REPL prints nothing.",
          "4. Finally, create a virtual environment in a folder named `.venv` with `python -m venv`, activate it, install one package with `python -m pip install` (for example `requests`), and confirm that it appears in the output of `python -m pip list`.",
        ].join("\n"),
      },
    },
  },

  bossQuest: {
    questions: [
      q("boss-q1", "Which loop prints the numbers 1, 2 and 3, each on its own line?", [
        ["`for n in range(1, 4): print(n)`", "The range starts at the first value given and stops before the second.", true],
        ["`for n in range(3): print(n)`", "A single argument makes the count start from zero, so the first number printed is zero."],
        ["`for n in range(1, 3): print(n)`", "The stop value is excluded, so the loop ends one number early."],
        ["`for n in range(4): print(n)`", "It starts from zero and prints one number too many."],
      ]),
      q("boss-q2", 'What is the purpose of the guard `if __name__ == "__main__":` in a file?', [
        ["Its block runs only when the file is executed directly, not when it is imported", "It lets a file act both as a program and as a reusable module.", true],
        ["Its block runs only when the file is imported by another file", "On import, __name__ holds the module's name, so the condition fails then."],
        ["Its block runs only if the file contains no errors", "The condition compares a name and says nothing about errors."],
        ["Its block is skipped by the interpreter", "The block runs normally whenever the condition holds."],
      ]),
      q("boss-q3", "Which statement sorts the list `scores` in place, from lowest to highest?", [
        ["`scores.sort()`", "The sort() method reorders the existing list ascending by default.", true],
        ["`sorted(scores)`", "It returns a new sorted list and leaves scores in its original order."],
        ["`scores.sort(reverse=True)`", "That also sorts in place, but from highest to lowest."],
        ["`scores.order()`", "Lists have no method with this name."],
      ]),
      q("boss-q4", "What is the difference between typing `python` on its own and typing `python app.py`?", [
        ["On its own it opens the interactive prompt, while with a file name it executes that script", "The file name tells the interpreter what to run.", true],
        ["On its own it checks the installation, while with a file name it installs the script", "The interpreter does not install scripts."],
        ["There is no difference, because both execute app.py", "Without a file name the interpreter has nothing to execute."],
        ["On its own it re-runs the last script you used", "The interpreter keeps no memory of earlier scripts."],
      ]),
      q("boss-q5", "What is the value of `17 % 5`?", [
        ["`2`", "The percent sign gives the remainder left after dividing.", true],
        ["`3`", "That is what floor division gives, not the remainder."],
        ["`3.4`", "That is the result of true division with a single slash."],
        ["`12`", "The remainder is what is left over after dividing, not the difference of the operands."],
      ]),
      q("boss-q6", 'If `s = "banana"`, what does `s.replace("a", "o")` return?', [
        ["`bonono`", "Every matching letter is replaced, and a new string is returned.", true],
        ["`bonana`", "The method replaces every match, not only the first one."],
        ["`banana`", "The method returns a changed copy, so the result differs from the original text."],
        ["`bnn`", "The method swaps text for other text rather than removing it."],
      ]),
      q("boss-q7", "How many branches of an `if`, `elif`, `elif`, `else` chain run in a single pass?", [
        ["Exactly one", "The first branch with a true condition runs, or the else branch if none does.", true],
        ["Every branch whose condition is true", "Once a branch has run, the remaining tests are skipped."],
        ["All of them, in order", "Later tests are not even evaluated after a branch has run."],
        ["Exactly two: the first true branch and then the else branch", "The else branch runs only when no earlier condition was true, so it never runs after another branch."],
      ]),
      q("boss-q8", "Which loop prints every key and its value from a dictionary `d`?", [
        ["`for k, v in d.items(): print(k, v)`", "The items() method yields each key together with its value.", true],
        ["`for k, v in d: print(k, v)`", "Looping over a dictionary directly yields only its keys."],
        ["`for k, v in d.keys(): print(k, v)`", "The keys() method yields keys only, with no values."],
        ["`for k, v in d.values(): print(k, v)`", "The values() method yields values only, with no keys."],
      ]),
      q("boss-q9", 'A function is defined as `def double(n): return n * 2`. What does `double("ab")` return?', [
        ["`abab`", "Multiplying text by an integer repeats the text.", true],
        ["`ab2`", "Multiplication repeats text; nothing is appended."],
        ["An error, because n must be a number", "Python does not check parameter types, and text can be repeated with the star operator."],
        ["`abba`", "Repeating text never reverses anything."],
      ]),
      q("boss-q10", "A script reads a file and must show a friendly message if the file is missing. What is the best approach?", [
        ["Open it inside a `try` block and catch `FileNotFoundError`, then print the message", "It handles exactly the expected problem and still reports other bugs.", true],
        ["Use a bare `except` that does nothing", "Hiding every error also hides real bugs."],
        ["Do nothing and let the traceback appear", "An unhandled exception ends with a traceback rather than a friendly message."],
        ["Open the file in write mode so that it always exists", "Write mode would erase an existing file, which changes the data the program should read."],
      ]),
    ],
    capstoneTask: [
      "Build a small word-frequency program in a file named `wordcount.py`.",
      "",
      "1. Write a function `count_words(text)` that lowercases the text, splits it into words and returns a dictionary of counts.",
      "2. In the main part, guarded by `if __name__ == \"__main__\":`, ask for a file name with `input()`, which returns the typed text as a string.",
      "3. Read the file with a `with` statement inside `try` and `except FileNotFoundError`, and print a friendly message if it is missing.",
      "4. Otherwise build a list of `(count, word)` tuples from the dictionary's `items()`, sort it with `sorted(pairs, reverse=True)` so the highest counts come first, then loop over the first three and print each one in an f-string such as `\"the: 4\"`.",
      "5. Add comments, use the standard library only, and test it both on a file you create and on a file name that does not exist.",
    ].join("\n"),
  },

  links: {
    "running-python": [
      {
        title: "Python tutorial: Using the Python Interpreter",
        url: "https://docs.python.org/3/tutorial/interpreter.html",
      },
      {
        title: "Python tutorial: An Informal Introduction to Python",
        url: "https://docs.python.org/3/tutorial/introduction.html",
      },
    ],
    "variables-types": [
      {
        title: "Python tutorial: An Informal Introduction to Python",
        url: "https://docs.python.org/3/tutorial/introduction.html",
      },
      {
        title: "Python library: Built-in Types",
        url: "https://docs.python.org/3/builtins/stdtypes.html",
      },
    ],
    strings: [
      {
        title: "Python tutorial: An Informal Introduction to Python",
        url: "https://docs.python.org/3/tutorial/introduction.html",
      },
      {
        title: "Python tutorial: Input and Output",
        url: "https://docs.python.org/3/tutorial/inputoutput.html",
      },
    ],
    conditionals: [
      {
        title: "Python tutorial: More Control Flow Tools",
        url: "https://docs.python.org/3/tutorial/controlflow.html",
      },
    ],
    "lists-and-tuples": [
      {
        title: "Python tutorial: Data Structures",
        url: "https://docs.python.org/3/tutorial/datastructures.html",
      },
    ],
    loops: [
      {
        title: "Python tutorial: More Control Flow Tools",
        url: "https://docs.python.org/3/tutorial/controlflow.html",
      },
    ],
    "dicts-and-sets": [
      {
        title: "Python tutorial: Data Structures",
        url: "https://docs.python.org/3/tutorial/datastructures.html",
      },
    ],
    functions: [
      {
        title: "Python tutorial: More Control Flow Tools",
        url: "https://docs.python.org/3/tutorial/controlflow.html",
      },
    ],
    "files-and-exceptions": [
      {
        title: "Python tutorial: Input and Output",
        url: "https://docs.python.org/3/tutorial/inputoutput.html",
      },
      {
        title: "Python tutorial: Errors and Exceptions",
        url: "https://docs.python.org/3/tutorial/errors.html",
      },
    ],
    "modules-and-packages": [
      {
        title: "Python tutorial: Modules",
        url: "https://docs.python.org/3/tutorial/modules.html",
      },
      {
        title: "Python tutorial: Virtual Environments and Packages",
        url: "https://docs.python.org/3/tutorial/venv.html",
      },
    ],
  },
};
