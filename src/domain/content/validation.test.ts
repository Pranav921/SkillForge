import { describe, expect, it } from "vitest";
import {
  makeBody,
  makeBossContent,
  makeOutline,
  makeQuestions,
  makeSkillContent,
  makeStarterTree,
} from "./fixtures";
import type { Question, SkillContent, SkillTreeOutline } from "./schemas";
import { goalRefusalSchema } from "./schemas";
import { loadStarterTree } from "./starter-tree";
import {
  LESSON_TARGET_WORDS,
  validateAnswerLengths,
  validateBossQuestContent,
  validateGoalRefusal,
  validateLesson,
  validateSkillContent,
  validateSkillTree,
  type ValidationResult,
} from "./validation";

const codes = (r: { ok: boolean; violations?: { code: string }[] }) =>
  r.violations ? r.violations.map((v) => v.code) : [];

function tree(mutate: (t: SkillTreeOutline) => void): SkillTreeOutline {
  const t = makeOutline();
  mutate(t);
  return t;
}
function extraSkill(t: SkillTreeOutline, n: number) {
  t.skills.push({
    ...t.skills[0],
    id: `x${n}`,
    name: `Extra ${n}`,
    prerequisites: ["s1"],
  });
}

describe("Skill Tree validation", () => {
  it("accepts the valid baseline", () => {
    expect(validateSkillTree(makeOutline())).toEqual({ ok: true });
  });

  const cases: [string, (t: SkillTreeOutline) => void, string][] = [
    ["too few Skills", (t) => void t.skills.pop(), "skill_count"],
    [
      "too many Skills",
      (t) => {
        for (let i = 0; i < 6; i++) extraSkill(t, i);
      },
      "skill_count",
    ],
    [
      "duplicate id",
      (t) => {
        t.skills[1].id = "s1";
      },
      "duplicate_skill_id",
    ],
    [
      "duplicate name, case-insensitive",
      (t) => {
        t.skills[1].name = "SKILL 1";
      },
      "duplicate_skill_name",
    ],
    [
      "unknown prerequisite",
      (t) => {
        t.skills[1].prerequisites = ["nope"];
      },
      "unknown_prerequisite",
    ],
    [
      "self prerequisite",
      (t) => {
        t.skills[1].prerequisites = ["s2"];
      },
      "self_prerequisite",
    ],
    [
      "cycle",
      (t) => {
        t.skills[0].prerequisites = ["s10"];
      },
      "cycle",
    ],
    [
      "no root Skill",
      (t) => {
        t.skills[0].prerequisites = ["s2"];
      },
      "no_root_skill",
    ],
    [
      "no boss quest",
      (t) => {
        t.bossQuests = [];
      },
      "boss_quest_count",
    ],
    [
      "two boss quests",
      (t) => {
        t.bossQuests.push({ name: "B2", description: "d" });
      },
      "boss_quest_count",
    ],
    [
      "tier 0",
      (t) => {
        t.skills[0].tier = 0;
      },
      "invalid_tier",
    ],
    [
      "tier 4",
      (t) => {
        t.skills[0].tier = 4;
      },
      "invalid_tier",
    ],
    [
      "bad quest type",
      (t) => {
        t.skills[0].questType = "essay";
      },
      "invalid_quest_type",
    ],
  ];
  it.each(cases)("reports %s", (_n, mutate, code) => {
    expect(codes(validateSkillTree(tree(mutate)) as never)).toContain(code);
  });

  it("accepts 15 Skills", () => {
    const t = tree((x) => {
      for (let i = 0; i < 5; i++) extraSkill(x, i);
    });
    expect(validateSkillTree(t).ok).toBe(true);
  });

  it("names the Skills in a cycle and reports unreachable Skills", () => {
    const t = tree((x) => {
      x.skills[8].prerequisites = ["s10"];
      x.skills[9].prerequisites = ["s9"];
    });
    const r = validateSkillTree(t);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      const cycle = r.violations.find((v) => v.code === "cycle")!;
      expect(cycle.message).toContain("s9");
      expect(cycle.message).toContain("s10");
      expect(cycle.message).not.toContain("s8");
      expect(r.violations.map((v) => v.code)).toContain("unreachable_skill");
    }
  });

  it("returns every violation, not just the first", () => {
    const r = validateSkillTree(
      tree((t) => {
        t.bossQuests = [];
        t.skills[0].tier = 9;
        t.skills[1].id = "s1";
      }),
    );
    expect(codes(r as never)).toEqual(
      expect.arrayContaining([
        "boss_quest_count",
        "invalid_tier",
        "duplicate_skill_id",
      ]),
    );
  });
});

function withQuestions(q: Question[]): SkillContent {
  const c = makeSkillContent("knowledge");
  c.quest = { type: "knowledge", questions: q };
  return c;
}
function qs(mutate: (q: Question[]) => void, n = 5): Question[] {
  const q = makeQuestions(n);
  mutate(q);
  return q;
}

describe("Knowledge Quest validation", () => {
  it("accepts the baseline", () => {
    expect(validateSkillContent(makeSkillContent("knowledge"))).toEqual({
      ok: true,
    });
    expect(validateBossQuestContent(makeBossContent())).toEqual({ ok: true });
  });

  const cases: [string, Question[], string][] = [
    ["4 questions", makeQuestions(4), "question_count"],
    ["6 questions", makeQuestions(6), "question_count"],
    [
      "3 options",
      qs((q) => void q[0].options.pop()),
      "option_count",
    ],
    [
      "5 options",
      qs((q) => {
        q[0].options.push({ ...q[0].options[1], id: "z", text: "Extra" });
      }),
      "option_count",
    ],
    [
      "duplicate option text",
      qs((q) => {
        q[0].options[2].text = " CHOICE 1-1 ";
      }),
      "duplicate_option",
    ],
    [
      "empty option text",
      qs((q) => {
        q[0].options[2].text = "  ";
      }),
      "empty_option",
    ],
    [
      "no correct option",
      qs((q) => {
        q[0].options[0].correct = false;
      }),
      "correct_option_count",
    ],
    [
      "two correct options",
      qs((q) => {
        q[0].options[1].correct = true;
      }),
      "correct_option_count",
    ],
    [
      "empty Rationale",
      qs((q) => {
        q[0].options[1].rationale = " ";
      }),
      "missing_rationale",
    ],
    [
      "Rationale leaks answer",
      qs((q) => {
        q[0].options[1].rationale = "Not so; the answer is  choice   1-0 really.";
      }),
      "rationale_leaks_answer",
    ],
    [
      "URL in question",
      qs((q) => {
        q[0].text = "See www.example.com";
      }),
      "url_in_content",
    ],
    [
      "URL in option",
      qs((q) => {
        q[0].options[1].text = "http://x.io";
      }),
      "url_in_content",
    ],
    [
      "URL in Rationale",
      qs((q) => {
        q[0].options[1].rationale = "read https://x.io";
      }),
      "url_in_content",
    ],
  ];
  it.each(cases)("rejects %s", (_n, questions, code) => {
    expect(codes(validateSkillContent(withQuestions(questions)) as never)).toContain(
      code,
    );
  });

  const leakCodes = (answer: string, rationale: string) => {
    const q = qs((x) => {
      x[0].options[0].text = answer;
      x[0].options[1].rationale = rationale;
    });
    return codes(validateSkillContent(withQuestions(q)) as never);
  };

  it.each([
    ["2", "The correct answer is 2."],
    ["2", "It equals 2, not 4"],
    ["2", 'Pick "2"'],
    ["2", "2 is what you get"],
    ["2", "The value is 2"],
    ["2", "Is it 2? No."],
    ["2", "(the answer is 2)"],
    ["2", "Run “2” instead"],
    ["2", "Use `2` here"],
    ["x²", "The result is x²."],
    ["()", "Call it with () here"],
    // Four characters or more: still a substring match.
    ["1024", "That gives x10245."],
  ])("rejects a Rationale that states the answer %j: %j", (answer, rationale) => {
    expect(leakCodes(answer, rationale)).toContain("rationale_leaks_answer");
  });

  it.each([
    ["2", "It factors as (x-1)(x-2)"],
    ["2", "That is x^2"],
    ["2", "That is 2x"],
    ["2", "That is 12"],
    ["2", "That is 2.5"],
    ["2", "That is f(2)"],
    ["x²", "That is 3x² + 1"],
  ])("accepts a short answer %j inside other notation: %j", (answer, rationale) => {
    expect(leakCodes(answer, rationale)).not.toContain("rationale_leaks_answer");
  });

  it("allows the correct option's own Rationale to mention its text", () => {
    const q = qs((x) => {
      x[0].options[0].rationale = "Choice 1-0 is right.";
    });
    expect(validateSkillContent(withQuestions(q)).ok).toBe(true);
  });

  it.each([[9], [11]])(
    "rejects a Boss Quest knowledge part with %i questions",
    (n) => {
      const b = makeBossContent();
      b.questions = makeQuestions(n);
      expect(codes(validateBossQuestContent(b) as never)).toContain(
        "question_count",
      );
    },
  );
});

describe("the answer-length check", () => {
  /** Questions whose correct option is the longest, unless `change` says otherwise. */
  const biased = (count: number, change: (q: Question[]) => void = () => {}) => {
    const q = makeQuestions(count);
    for (const question of q) question.options[0].text += " with more detail";
    change(q);
    return q;
  };
  const check = (q: Question[]) => codes(validateAnswerLengths(q, "Quiz") as never);
  /** Sizes the first question's wrong option to the correct one's length, plus `extra`. */
  const resize = (extra: number) => (q: Question[]) => {
    const [correct, wrong] = q[0].options;
    wrong.text = "w".repeat(correct.text.length + extra);
  };

  it.each([3, 5, 10])(
    "rejects %i questions whose correct option is always the longest",
    (n) => {
      expect(check(biased(n))).toEqual(["answer_length_bias"]);
    },
  );

  it("tells the model how to fix it", () => {
    const checked = validateAnswerLengths(biased(3), "Quiz");
    expect(checked.ok ? "" : checked.violations[0].message).toContain(
      "Make some wrong options as long and detailed as the correct one.",
    );
  });

  it("compares the trimmed texts", () => {
    const padded = biased(3, (q) => {
      q[0].options[1].text += " ".repeat(40);
    });
    expect(check(padded)).toEqual(["answer_length_bias"]);
  });

  it("accepts a quiz with one tie", () => {
    expect(check(biased(5, resize(0)))).toEqual([]);
  });

  it("accepts a quiz with one correct option shorter than a wrong one", () => {
    expect(check(biased(5, resize(1)))).toEqual([]);
  });

  it("accepts fewer than 3 questions", () => {
    expect(check(biased(2))).toEqual([]);
  });

  it("is not part of the content validators, which Starter Trees use", () => {
    const content = makeSkillContent("knowledge");
    content.quest = { type: "knowledge", questions: biased(5) };
    expect(validateSkillContent(content)).toEqual({ ok: true });
    expect(validateBossQuestContent({ ...makeBossContent(), questions: biased(10) })).toEqual({
      ok: true,
    });
  });
});

describe("Lesson validation", () => {
  const base = () => makeSkillContent("knowledge").lesson;
  it("exports the target word range", () => {
    expect(LESSON_TARGET_WORDS).toEqual({ min: 200, max: 400 });
  });
  it.each([[120], [600]])("accepts %i words", (n) => {
    expect(validateLesson({ ...base(), body: makeBody(n) }).ok).toBe(true);
  });
  const cases: [string, (l: ReturnType<typeof base>) => void, string][] = [
    [
      "119 words",
      (l) => {
        l.body = makeBody(119);
      },
      "lesson_length",
    ],
    [
      "601 words",
      (l) => {
        l.body = makeBody(601);
      },
      "lesson_length",
    ],
    [
      "1 search phrase",
      (l) => {
        l.searchPhrases = ["a"];
      },
      "search_phrase_count",
    ],
    [
      "6 search phrases",
      (l) => {
        l.searchPhrases = ["a", "b", "c", "d", "e", "f"];
      },
      "search_phrase_count",
    ],
    [
      "no objectives",
      (l) => {
        l.learningObjectives = [];
      },
      "missing_objectives",
    ],
    [
      "blank objective",
      (l) => {
        l.learningObjectives = [" "];
      },
      "missing_objectives",
    ],
    [
      "URL in body",
      (l) => {
        l.body += " https://evil.example";
      },
      "url_in_content",
    ],
    [
      "www in objective",
      (l) => {
        l.learningObjectives = ["visit www.x.com"];
      },
      "url_in_content",
    ],
    [
      "URL in search phrase",
      (l) => {
        l.searchPhrases = ["a", "http://b"];
      },
      "url_in_content",
    ],
  ];
  it.each(cases)("rejects %s", (_n, mutate, code) => {
    const l = base();
    mutate(l);
    expect(codes(validateLesson(l) as never)).toContain(code);
  });

  it.each([
    ["protocol-relative Markdown link", "[x](//evil.example/a)"],
    ["protocol-relative Markdown image", "![x](//evil.example/a.png)"],
    ["bare protocol-relative URL", "see //evil.example/a"],
    ["protocol-relative URL in quotes", 'src="//evil.example/a.png"'],
    ["extra leading slashes", "[x](///evil.example/a)"],
    ["backslash host", "[x](\\\\evil.example\\a)"],
  ])("rejects a %s in every Lesson text field", (_n, text) => {
    const body = base();
    body.body += ` ${text}`;
    const obj = base();
    obj.learningObjectives = [text];
    const phrase = base();
    phrase.searchPhrases = ["a", text];
    for (const l of [body, obj, phrase]) {
      expect(codes(validateLesson(l) as never)).toContain("url_in_content");
    }
  });

  it.each([
    ["A // B"],
    ["x = 1; // a comment"],
    ["use and/or or either/or"],
    ["a path like src/app/page.tsx"],
    ["C: // note"],
  ])("does not reject ordinary text %j", (text) => {
    const l = base();
    l.body += ` ${text}`;
    l.learningObjectives = [text];
    l.searchPhrases = ["a", text];
    expect(codes(validateLesson(l) as never)).not.toContain("url_in_content");
  });
});

describe("protocol-relative URLs in Quest text", () => {
  const text = "![x](//evil.example/a.png)";
  it("rejects them in question, option and Rationale text", () => {
    const q = qs(() => {});
    q[0].text = text;
    q[1].options[0].text = text;
    q[2].options[1].rationale = text;
    const found = codes(
      validateSkillContent(withQuestions(q)) as never,
    ).filter((c) => c === "url_in_content");
    expect(found.length).toBeGreaterThanOrEqual(3);
  });
  it("rejects them in Practical Quest and capstone tasks", () => {
    const c = makeSkillContent("practical");
    c.quest = { type: "practical", task: text };
    expect(codes(validateSkillContent(c) as never)).toContain("url_in_content");
    const b = makeBossContent();
    b.capstoneTask = text;
    expect(codes(validateBossQuestContent(b) as never)).toContain(
      "url_in_content",
    );
  });
});

describe("task validation", () => {
  it.each([
    ["", "empty_task"],
    ["   ", "empty_task"],
    ["see https://x.io", "url_in_content"],
  ])("rejects Practical Quest task %j", (task, code) => {
    const c = makeSkillContent("practical");
    c.quest = { type: "practical", task };
    expect(codes(validateSkillContent(c) as never)).toContain(code);
  });
  it.each([
    ["", "empty_task"],
    ["go to www.x.io", "url_in_content"],
  ])("rejects capstone task %j", (task, code) => {
    const b = makeBossContent();
    b.capstoneTask = task;
    expect(codes(validateBossQuestContent(b) as never)).toContain(code);
  });
  it("accepts a non-empty task", () => {
    expect(validateSkillContent(makeSkillContent("practical")).ok).toBe(true);
  });
  it("accepts a multi-line numbered Markdown task", () => {
    const task = "Build a script.\n\n1. Create `main.py`.\n2. Print `__name__`.\n3. Run it.";
    const c = makeSkillContent("practical");
    c.quest = { type: "practical", task };
    expect(validateSkillContent(c)).toEqual({ ok: true });
    const b = makeBossContent();
    b.capstoneTask = task;
    expect(validateBossQuestContent(b)).toEqual({ ok: true });
  });
});

describe("URLs in outline text", () => {
  const urls = [
    ["http URL", "see https://evil.example/a"],
    ["www URL", "go to www.evil.example"],
    ["protocol-relative URL", "see //evil.example/a"],
  ] as const;
  const fields: [string, (t: SkillTreeOutline, text: string) => void][] = [
    ["Skill name", (t, x) => void (t.skills[0].name = x)],
    ["Skill description", (t, x) => void (t.skills[1].description = x)],
    ["Skill learning objective", (t, x) => void (t.skills[2].learningObjectives[0] = x)],
    ["Boss Quest name", (t, x) => void (t.bossQuests[0].name = x)],
    ["Boss Quest description", (t, x) => void (t.bossQuests[0].description = x)],
  ];
  for (const [field, set] of fields) {
    it.each(urls)(`rejects a %s in a ${field}`, (_label, text) => {
      expect(codes(validateSkillTree(tree((t) => set(t, text))) as never)).toContain(
        "url_in_content",
      );
    });
  }
  it("accepts prose with a slash pair that is not a URL", () => {
    const t = tree((x) => void (x.skills[0].description = "Plan A // plan B"));
    expect(validateSkillTree(t)).toEqual({ ok: true });
  });
});

describe("URLs written without slashes", () => {
  it.each([
    ["https:evil.example"],
    ["[guide](https:evil.example/x)"],
    ["<https:evil.example>"],
    ["[1]: https:evil.example"],
    ["HTTP:EVIL.EXAMPLE"],
    ["mailto:a@b.example"],
    ["ftp:evil.example"],
    ["JavaScript:alert(1)"],
    ["data:text/html,x"],
    ["data:,x"],
    ["https:/evil.example"],
    ["https:\\evil.example"],
    ["https:%2F%2Fevil.example"],
    ["javascript:alert(1)"],
    ["javascript:(alert)(1)"],
    ["javascript:%61lert(1)"],
    ["glued onhttps://evil.example"],
    ["see http://evil.example"],
    ["go to www.evil.example"],
    ["see //evil.example/a"],
    ["//example.com"],
    ["see //example.com/x"],
    ["\\\\example.com"],
    ["//[::1]/x"],
    ["//@example.com"],
    ['"//example.com"'],
    ["`//example.com`"],
    ["//пример.example"],
    ["//127.0.0.1/x"],
    ["//%65xample.com"],
    ["//_host.example"],
    ["//-host.example"],
    ["http://example.com"],
    ["https://example.com"],
    ["www.example.com"],
  ])("rejects %j wherever the URL check applies", (text) => {
    const lesson = makeSkillContent("knowledge").lesson;
    lesson.body += ` ${text}`;
    const practical = makeSkillContent("practical");
    practical.quest = { type: "practical", task: text };
    const boss = makeBossContent();
    boss.capstoneTask = text;
    const results = [
      validateLesson(lesson),
      validateSkillContent(practical),
      validateBossQuestContent(boss),
      validateSkillTree(tree((t) => void (t.skills[0].description = text))),
      validateGoalRefusal({ reason: "too_vague", message: text }),
    ];
    for (const r of results) expect(codes(r as never)).toContain("url_in_content");
  });

  it.each([
    ["JavaScript: the basics"],
    ["Clean your data: remove duplicates"],
    ["HTTP: the protocol behind the web"],
    ["Write the mailto: prefix before an address"],
    ["def total(data: list) -> int:"],
    ["metadata:"],
    ["const user = { data: rows };"],
    ["metadata: the title"],
    ["metadata:text/html"],
    ["Use HTTP and HTTPS."],
    ["the data : a list"],
    ["Use +, -, *, /, //, % and ** correctly"],
    ["use the `//` operator"],
    ["`x //= 2`"],
    ["(//)"],
    ["A // B"],
  ])("does not reject ordinary text %j", (text) => {
    const lesson = makeSkillContent("knowledge").lesson;
    lesson.body += ` ${text}`;
    lesson.learningObjectives = [text];
    lesson.searchPhrases = ["a", text];
    const practical = makeSkillContent("practical");
    practical.quest = { type: "practical", task: text };
    const boss = makeBossContent();
    boss.capstoneTask = text;
    const results = [
      validateLesson(lesson),
      validateSkillContent(practical),
      validateBossQuestContent(boss),
      validateSkillTree(tree((t) => void (t.skills[0].description = text))),
      validateGoalRefusal({ reason: "too_vague", message: text }),
    ];
    for (const r of results) expect(codes(r as never)).not.toContain("url_in_content");
  });
});

describe("Skill name and description limits", () => {
  it("accepts a name of 80 characters and a description of 500", () => {
    const t = tree((x) => {
      x.skills[0].name = "n".repeat(80);
      x.skills[0].description = "d".repeat(500);
    });
    expect(validateSkillTree(t)).toEqual({ ok: true });
  });
  it("rejects a name of 81 characters", () => {
    const t = tree((x) => void (x.skills[0].name = "n".repeat(81)));
    expect(codes(validateSkillTree(t) as never)).toEqual(["skill_name_length"]);
  });
  it("rejects a description of 501 characters", () => {
    const t = tree((x) => void (x.skills[0].description = "d".repeat(501)));
    expect(codes(validateSkillTree(t) as never)).toEqual(["skill_description_length"]);
  });
});

describe("Goal refusal URL validation", () => {
  it("rejects a message with a URL", () => {
    const r = validateGoalRefusal({ reason: "too_vague", message: "Try www.x.io" });
    expect(codes(r as never)).toEqual(["url_in_content"]);
  });
  it("accepts a plain message", () => {
    expect(validateGoalRefusal({ reason: "unsafe", message: "Not allowed." })).toEqual({
      ok: true,
    });
  });
});

describe("Goal refusal schema", () => {
  it.each(["too_vague", "not_learnable", "unsafe"])("accepts %s", (reason) => {
    expect(goalRefusalSchema.safeParse({ reason, message: "m" }).success).toBe(
      true,
    );
  });
  it("rejects other reasons", () => {
    expect(
      goalRefusalSchema.safeParse({ reason: "meh", message: "m" }).success,
    ).toBe(false);
  });
});

describe("Starter Tree loader", () => {
  const c = (r: ValidationResult | ReturnType<typeof loadStarterTree>) =>
    codes(r as never);
  it("accepts a valid file, including links", () => {
    expect(loadStarterTree(makeStarterTree()).ok).toBe(true);
  });
  it("reports schema errors", () => {
    expect(c(loadStarterTree({ outline: 1 }))).toContain("schema");
  });
  it("runs tree validation", () => {
    const f = makeStarterTree();
    f.outline.bossQuests = [];
    expect(c(loadStarterTree(f))).toContain("boss_quest_count");
  });
  it("runs content validation, including URLs outside the links field", () => {
    const f = makeStarterTree();
    f.skills.s1.lesson.body += " https://evil.example";
    expect(c(loadStarterTree(f))).toContain("url_in_content");
  });
  it("runs Boss Quest validation", () => {
    const f = makeStarterTree();
    f.bossQuest.capstoneTask = "";
    expect(c(loadStarterTree(f))).toContain("empty_task");
  });
  it("reports missing content and Quest type mismatch", () => {
    const f = makeStarterTree();
    delete f.skills.s1;
    f.skills.s2 = makeSkillContent("knowledge");
    const found = c(loadStarterTree(f));
    expect(found).toContain("missing_content");
    expect(found).toContain("quest_type_mismatch");
  });
});
