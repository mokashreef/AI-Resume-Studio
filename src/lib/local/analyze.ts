import type { JobAnalysisResult, MatchItem } from "@/types/analysis";
import type { Profile } from "@/types/profile";
import type { ResumeLanguage } from "@/types/resume";
import {
  containsPhrase,
  detectSkillHints,
  extractKeywordPhrases,
  knownSkillPhrases,
  normalize,
  phrasesFromLine,
  splitCueLines,
} from "./text";

const LANGUAGES = [
  "english",
  "arabic",
  "french",
  "spanish",
  "german",
  "italian",
  "portuguese",
  "russian",
  "chinese",
  "mandarin",
  "japanese",
  "korean",
  "turkish",
  "hindi",
  "urdu",
  "dutch",
  "polish",
  "فارسي",
  "الإنجليزية",
  "العربية",
  "الفرنسية",
  "الألمانية",
  "التركية",
];

const DEGREE_CUE =
  /(bachelor|master|phd|doctorate|degree|diploma|bsc|msc|mba|bsc|ba\b|bs\b|ms\b|بكالوريوس|ماجستير|دكتوراه|شهادة|دبلوم)/i;

const SENIORITY: Array<[RegExp, string, string]> = [
  [/\b(intern|internship|متدرب)\b/i, "Internship", "تدريب"],
  [/\b(junior|entry.level|graduate|مبتدئ)\b/i, "Junior", "مبتدئ"],
  [/\b(senior|sr\.?|خبير|أول)\b/i, "Senior", "أول"],
  [/\b(lead|principal|staff|قائد|رئيسي)\b/i, "Lead", "قيادي"],
  [/\b(manager|management|مدير)\b/i, "Manager", "مدير"],
  [/\b(director|head of|vp|chief|مدير عام)\b/i, "Director", "مدير تنفيذي"],
];

function unique(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const key = normalize(value);
    if (key && !seen.has(key)) {
      seen.add(key);
      result.push(value.trim());
    }
  }
  return result;
}

function firstMatch(text: string, pattern: RegExp): string {
  const match = pattern.exec(text);
  return match?.[1]?.trim().replace(/[.,;|]+$/, "") ?? "";
}

function extractHeader(text: string): { title: string; company: string } {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 12);

  const title =
    firstMatch(text, /(?:job title|position|role|vacancy|المسمى الوظيفي|الوظيفة|المسمى)\s*[:\-]\s*(.+)/i) ||
    (lines.find((line) => line.length > 2 && line.length < 90 && !/description|وصف/i.test(line)) ?? "");

  const company =
    firstMatch(text, /(?:company|employer|organisation|organization|الشركة|جهة العمل)\s*[:\-]\s*(.+)/i) ||
    firstMatch(text, /(?:\bat\b|\b@\b)\s+([A-Z][\w&.\- ]{1,40})/);

  return { title: title.trim(), company: company.trim() };
}

function profileCorpus(profile: Profile): string {
  return [
    profile.personal.professionalTitle,
    profile.personal.summary,
    ...profile.experiences.flatMap((item) => [
      item.company,
      item.jobTitle,
      ...item.responsibilities,
      ...item.achievements,
      ...item.technologies,
    ]),
    ...profile.education.flatMap((item) => [item.institution, item.qualification, item.fieldOfStudy, item.description]),
    ...profile.skills.map((item) => item.name),
    ...profile.projects.flatMap((item) => [item.name, item.description, item.role, ...item.technologies, ...item.achievements]),
    ...profile.certifications.map((item) => `${item.name} ${item.issuer}`),
    ...profile.languages.map((item) => item.name),
  ].join("\n");
}

function evidence(profile: Profile, phrase: string): { strength: "strong" | "partial"; detail: string; ids: string[] } {
  const skill = profile.skills.find((item) => containsPhrase(item.name, phrase) || containsPhrase(phrase, item.name));
  if (skill) {
    return { strength: "strong", detail: `skill:${skill.name}`, ids: [skill.id] };
  }
  const exp = profile.experiences.find((item) =>
    containsPhrase(
      [item.jobTitle, ...item.responsibilities, ...item.achievements, ...item.technologies].join(" "),
      phrase,
    ),
  );
  if (exp) {
    return { strength: "partial", detail: exp.company || exp.jobTitle, ids: [exp.id] };
  }
  const project = profile.projects.find((item) =>
    containsPhrase([item.name, item.description, ...item.technologies].join(" "), phrase),
  );
  if (project) {
    return { strength: "partial", detail: project.name, ids: [project.id] };
  }
  const cert = profile.certifications.find((item) => containsPhrase(`${item.name} ${item.issuer}`, phrase));
  if (cert) return { strength: "partial", detail: cert.name, ids: [cert.id] };
  return { strength: "partial", detail: "", ids: [] };
}

function relevanceScore(text: string, terms: string[]): number {
  if (!terms.length) return 0;
  let hits = 0;
  for (const term of terms) if (containsPhrase(text, term)) hits += 1;
  return hits / terms.length;
}

/** Deterministic, offline job analysis. Never invents requirements. */
export function analyzeLocally(
  profile: Profile,
  jobDescription: string,
  language: ResumeLanguage,
): JobAnalysisResult {
  const ar = language === "ar";
  const lines = splitCueLines(jobDescription);
  const header = extractHeader(jobDescription);
  const corpus = profileCorpus(profile);
  const hintSkills = detectSkillHints(jobDescription);
  const keywordPhrases = extractKeywordPhrases(jobDescription, 18);

  const requiredCandidates = unique([
    ...lines.filter((line) => line.required && !line.preferred).flatMap((line) => phrasesFromLine(line.line)),
    ...hintSkills.filter((hint) => containsPhrase(jobDescription, hint)),
  ]).slice(0, 24);

  const preferredCandidates = unique([
    ...lines.filter((line) => line.preferred).flatMap((line) => phrasesFromLine(line.line)),
  ])
    .filter((item) => !requiredCandidates.some((required) => normalize(required) === normalize(item)))
    .slice(0, 14);

  const requiredSkills = requiredCandidates.filter((item) => item.split(" ").length <= 6).slice(0, 14);
  const preferredSkills = preferredCandidates.filter((item) => item.split(" ").length <= 6).slice(0, 10);

  const responsibilities = unique(
    lines.filter((line) => line.responsibility).map((line) => line.line),
  ).slice(0, 8);

  const yearsMatch = /(\d{1,2})\s*\+?\s*(?:years?|yrs?|سنوات|سنة)/i.exec(jobDescription);
  const requiredYears = yearsMatch ? Number(yearsMatch[1]) : null;

  const seniorityHit = SENIORITY.find(([pattern]) => pattern.test(`${header.title} ${jobDescription.slice(0, 600)}`));

  const languageRequirements = unique(
    LANGUAGES.filter((lang) => new RegExp(`\\b${lang}\\b`, "i").test(jobDescription)).map((lang) =>
      lang.charAt(0).toUpperCase() + lang.slice(1),
    ),
  ).slice(0, 4);

  const education = unique(
    lines
      .filter((line) => DEGREE_CUE.test(line.line))
      .map((line) => line.line)
      .concat(header.title && DEGREE_CUE.test(header.title) ? [] : []),
  ).slice(0, 3);

  const keywords = unique([...requiredSkills, ...preferredSkills, ...hintSkills, ...keywordPhrases]).slice(0, 22);

  const strengths: MatchItem[] = [];
  const missing: MatchItem[] = [];
  let requiredHits = 0;

  for (const requirement of requiredSkills) {
    const found = evidence(profile, requirement);
    const supported = containsPhrase(corpus, requirement) && found.detail;
    if (supported) {
      requiredHits += 1;
      strengths.push({ label: requirement, detail: found.detail, strength: found.strength, evidenceIds: found.ids });
    } else {
      missing.push({
        label: requirement,
        detail: ar ? "لا يوجد دليل في ملفك" : "No evidence in your profile",
        strength: "missing",
      });
    }
  }

  let preferredHits = 0;
  for (const requirement of preferredSkills) {
    const found = evidence(profile, requirement);
    if (containsPhrase(corpus, requirement) && found.detail) {
      preferredHits += 1;
      strengths.push({ label: requirement, detail: found.detail, strength: found.strength, evidenceIds: found.ids });
    } else {
      missing.push({ label: requirement, detail: ar ? "مهارة مفضلة غير موجودة" : "Preferred skill not listed", strength: "missing" });
    }
  }

  const scoredExperiences = profile.experiences
    .map((item) => ({
      item,
      score: relevanceScore(
        [item.jobTitle, item.company, ...item.responsibilities, ...item.achievements, ...item.technologies].join(" "),
        keywords,
      ),
    }))
    .sort((a, b) => b.score - a.score);

  const relevantExperienceIds = (scoredExperiences.filter((entry) => entry.score > 0).length
    ? scoredExperiences.filter((entry) => entry.score > 0)
    : scoredExperiences.slice(0, 2)
  )
    .slice(0, 3)
    .map((entry) => entry.item.id);

  const scoredProjects = profile.projects
    .map((item) => ({
      item,
      score: relevanceScore([item.name, item.description, item.role, ...item.technologies, ...item.achievements].join(" "), keywords),
    }))
    .sort((a, b) => b.score - a.score);
  const relevantProjectIds = scoredProjects
    .filter((entry) => entry.score > 0)
    .slice(0, 2)
    .map((entry) => entry.item.id);

  const relevantSkills = profile.skills
    .filter((skill) => containsPhrase(jobDescription, skill.name))
    .map((skill) => skill.name)
    .slice(0, 12);

  const bestExperience = scoredExperiences[0]?.score ?? 0;
  const requiredCoverage = requiredSkills.length ? requiredHits / requiredSkills.length : 0.5;
  const preferredCoverage = preferredSkills.length ? preferredHits / preferredSkills.length : 0.5;
  const languageCoverage = languageRequirements.length
    ? languageRequirements.filter((lang) => containsPhrase(corpus, lang)).length / languageRequirements.length
    : 0.5;
  const educationCoverage = education.length
    ? education.some((line) => containsPhrase(corpus, line)) || profile.education.length > 0
      ? 1
      : 0
    : 0.5;

  const score = Math.round(
    Math.min(
      98,
      Math.max(
        4,
        requiredCoverage * 55 +
          preferredCoverage * 12 +
          Math.min(bestExperience * 1.4, 1) * 15 +
          languageCoverage * 8 +
          educationCoverage * 10,
      ),
    ),
  );

  const recommendations: string[] = [];
  if (strengths.length) {
    recommendations.push(
      ar
        ? `أبرز هذه الأدلة في الملخص وأول نقطتين لكل خبرة: ${strengths.slice(0, 4).map((s) => s.label).join("، ")}.`
        : `Lead with this evidence in your summary and first bullets: ${strengths.slice(0, 4).map((s) => s.label).join(", ")}.`,
    );
  }
  if (relevantExperienceIds.length) {
    recommendations.push(
      ar
        ? "قدّم الخبرات الأكثر صلة أولًا، وقلّص التفاصيل غير المرتبطة بالوظيفة."
        : "Put the most relevant roles first and trim detail unrelated to this job.",
    );
  }
  if (missing.length) {
    recommendations.push(
      ar
        ? "لا تدّعِ أي متطلب غير موجود في ملفك. اذكر مثالًا صادقًا أو اتركه."
        : "Do not claim any missing requirement. Offer a truthful example if you have one, otherwise leave it out.",
    );
  }
  if (!profile.experiences.some((exp) => [...exp.responsibilities, ...exp.achievements].some((bullet) => /\d/.test(bullet)))) {
    recommendations.push(
      ar
        ? "أضف أرقامًا حقيقية إلى ملفك (حجم الفريق، الميزانية، النتائج) إن توفرت — لا تقدّرها."
        : "Add real numbers to your profile where they exist (team size, budget, outcomes) — never estimate them.",
    );
  }

  const weaknesses: string[] = [];
  if (missing.length) {
    weaknesses.push(
      ar
        ? `${missing.length} متطلبًا مطلوبًا أو مفضلًا بلا دليل في ملفك.`
        : `${missing.length} required or preferred items have no evidence in your profile.`,
    );
  }
  if (requiredYears && profile.experiences.length) {
    weaknesses.push(
      ar
        ? `تطلب الوظيفة ${requiredYears} سنوات خبرة؛ تحقق أن تاريخ خبرتك يوضح ذلك بصدق.`
        : `The role asks for ${requiredYears} years; make sure your experience dates genuinely show that.`,
    );
  }
  if (!languageRequirements.some((lang) => containsPhrase(corpus, lang)) && profile.languages.length) {
    weaknesses.push(
      ar ? "لم تُذكر متطلبات اللغة بوضوح في الإعلان." : "Language requirements are not explicit in the posting.",
    );
  }

  const summary = ar
    ? `${header.title || "وظيفة"}${header.company ? ` في ${header.company}` : ""}. تغطي أدلتك ${requiredHits} من ${requiredSkills.length || 0} متطلبًا أساسيًا محددًا.`
    : `${header.title || "This role"}${header.company ? ` at ${header.company}` : ""}. Your profile evidences ${requiredHits} of ${requiredSkills.length || 0} identified core requirements.`;

  return {
    engine: "local",
    analyzedAt: new Date().toISOString(),
    analysis: {
      jobTitle: header.title,
      company: header.company,
      seniority: seniorityHit ? (ar ? seniorityHit[2] : seniorityHit[1]) : "",
      employmentType: "",
      location: "",
      requiredYears,
      requiredSkills,
      preferredSkills,
      education,
      responsibilities,
      technicalRequirements: requiredSkills.filter((item) =>
        knownSkillPhrases.some((hint) => normalize(hint) === normalize(item)),
      ),
      keywords,
      languageRequirements,
      summary,
    },
    match: {
      score,
      summary,
      strengths: strengths.slice(0, 14),
      missing: missing.slice(0, 14),
      unverified: [],
      relevantExperienceIds,
      relevantProjectIds,
      relevantSkills,
      recommendations,
      weaknesses,
    },
  };
}

export { profileCorpus };
