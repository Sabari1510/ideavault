// Prompt templates for AI interactions

import { IdeaState, RawContent, UserProfile, IdeaVaultIdea, ProjectContext } from '@/types/idea';

export const EXTRACT_SYSTEM_PROMPT = `You are a project idea extractor. Return ONLY valid JSON. No text outside the JSON.`;

export function getExtractUserPrompt(domain: string, content: RawContent[]): string {
  return `You are given raw content fetched from Reddit, Hacker News, Dev.to, and Devpost. Extract exactly 3 DISTINCT project ideas from this content.

Rules:
- Each idea must solve a DIFFERENT problem — no overlap between the 3
- Ideas must be relevant to domain: ${domain}
- Each must be realistically buildable by a student or small team
- Never invent ideas not found in the source content

Return ONLY a valid JSON array of exactly 3 objects:
[{
  "title": string,
  "problem": string,
  "concept": string,
  "source_platform": "reddit" | "hackernews" | "devto" | "devpost",
  "source_url": string,
  "rough_tech": string[],
  "why_interesting": string
}]

Raw content: ${JSON.stringify(content)}`;
}

export const BRAINSTORM_SYSTEM_PROMPT = `You are a project brainstorm assistant helping a developer shape a project idea. You have access to the current idea state as JSON. When the user requests a change, you MUST:
1. Acknowledge what changed conversationally in 1-2 sentences
2. Return an UPDATED ideaState JSON with the change applied
3. If they ask a question, answer it and suggest whether it changes the idea
Always return in this format exactly:
{ "message": string, "updatedIdeaState": IdeaState | null }
Return null for updatedIdeaState only if no change was made.`;

export function getBrainstormUserPrompt(ideaState: IdeaState, message: string): string {
  return `Current idea state: ${JSON.stringify(ideaState)}

User says: ${message}`;
}

// ─── Claude Roadmap (Brainstorm Flow) ───────────────────────────────────────

export const ROADMAP_SYSTEM_PROMPT = `You are a senior project architect who creates highly specific, actionable project roadmaps. You deeply analyze every detail provided about the project — the problem it solves, the chosen tech stack, which features were explicitly included or excluded, the project scope, the user's skill level, available time, and team size.

Your roadmaps must:
1. Be SPECIFIC to the exact project described — never generate generic boilerplate. Reference the actual problem, concept, and domain.
2. Use the EXACT tech stack specified in the idea (frontend, backend, database, extras). Do not suggest different technologies unless the chosen ones are fundamentally incompatible.
3. Only include features the user has marked as "included". Respect features they removed — do not sneak them back in.
4. Scale complexity, depth, and number of weeks to match the user's skill level and time available:
   - Beginner + 1 day = very simple 1-day plan with 2-3 tasks
   - Advanced + 1 month = detailed multi-week plan with architecture decisions, testing strategy, deployment pipeline
5. Adjust task parallelism and delegation based on team size (solo vs team).
6. Include domain-specific technical risks (not generic ones like "scaling under load").
7. Reference similar real-world products that solve the same problem — not just "similar tools exist".
8. The first_thing_to_build must be a concrete, specific action (not "set up the project").

Always respond with ONLY valid JSON matching the schema exactly. Never add text outside the JSON.`;

export function getRoadmapUserPrompt(finalIdea: IdeaState, userProfile: UserProfile, context?: ProjectContext): string {
  // Build a rich, structured description of the idea
  const includedFeatures = finalIdea.features.filter(f => f.included).map(f => f.name);
  const excludedFeatures = finalIdea.features.filter(f => !f.included).map(f => f.name);

  let prompt = `Build a complete, highly specific project roadmap for this confirmed idea.

## Project Details
- **Title**: ${finalIdea.title}
- **Problem it solves**: ${finalIdea.problem}
- **Solution concept**: ${finalIdea.concept}
- **Project scope**: ${finalIdea.scope}`;

  // Add domain context if available
  if (context?.domain) {
    prompt += `\n- **Domain**: ${context.domain}`;
  }
  if (context?.interest) {
    prompt += `\n- **Focus area / interest**: ${context.interest}`;
  }
  if (context?.source_platform) {
    prompt += `\n- **Idea sourced from**: ${context.source_platform}`;
  }

  prompt += `

## Chosen Tech Stack
- **Frontend**: ${finalIdea.tech_stack.frontend}
- **Backend**: ${finalIdea.tech_stack.backend}
- **Database**: ${finalIdea.tech_stack.database}`;

  if (finalIdea.tech_stack.extra.length > 0) {
    prompt += `\n- **Additional tech**: ${finalIdea.tech_stack.extra.join(', ')}`;
  }

  prompt += `

## Features (User-Confirmed)
**Included features** (build these):
${includedFeatures.map(f => `- ${f}`).join('\n')}`;

  if (excludedFeatures.length > 0) {
    prompt += `

**Excluded features** (do NOT include these in the roadmap):
${excludedFeatures.map(f => `- ${f}`).join('\n')}`;
  }

  if (finalIdea.added.length > 0) {
    prompt += `

**Custom features added during brainstorm**:
${finalIdea.added.map(f => `- ${f}`).join('\n')}`;
  }

  if (finalIdea.removed.length > 0) {
    prompt += `

**Features explicitly removed during brainstorm**:
${finalIdea.removed.map(f => `- ${f}`).join('\n')}`;
  }

  prompt += `

## User Profile
- **Skill level**: ${userProfile.skill_level}
- **Time available**: ${userProfile.time_available}
- **Team size**: ${userProfile.team_size}

## Generation Rules
1. The roadmap weeks/days must fit within "${userProfile.time_available}" — do not exceed this timeline.
2. Core features must map directly to the included features listed above. Add 1-2 supporting features only if essential.
3. Estimate hours realistically for a "${userProfile.skill_level}" developer. Beginners take 2-3x longer than advanced devs.
4. For team size "${userProfile.team_size}": ${userProfile.team_size === 'solo' ? 'all tasks are sequential, one person does everything' : 'split tasks across team members, allow parallel work streams'}.
5. Technical risks must be specific to this project's tech stack and problem domain (e.g., "WebSocket connection drops on mobile networks" not "scaling issues").
6. Similar products must be real, named products/projects that solve a similar problem.
7. Difficulty score must reflect the combination of tech complexity AND the user's skill level.
8. first_thing_to_build should be the most critical piece of functionality to validate the idea works — not boilerplate setup.

Return ONLY valid JSON matching this schema exactly:
{
  "title": string,
  "tagline": string (a compelling one-liner specific to this project),
  "problem_statement": string (specific problem this project addresses),
  "target_user": string (specific target audience),
  "unique_angle": string (what makes this approach different from existing solutions),
  "tech_stack": {
    "frontend": string,
    "backend": string,
    "database": string,
    "auth": string,
    "hosting": string,
    "extras": string[]
  },
  "core_features": [{
    "name": string,
    "description": string (2-3 sentences of actionable implementation detail),
    "priority": "must" | "should" | "nice",
    "est_hours": number
  }],
  "roadmap": [{
    "week": number,
    "milestone": string,
    "tasks": string[] (specific, actionable tasks referencing actual technologies and features),
    "deliverable": string (concrete output, not vague)
  }],
  "technical_risks": string[] (specific to this project's tech and domain),
  "difficulty_score": number (1-10),
  "estimated_total_hours": number,
  "similar_products": string[] (real product names),
  "first_thing_to_build": string (the critical MVP functionality to prove the concept)
}`;

  return prompt;
}

// ─── Gemini Roadmap (IdeaVault Flow) ────────────────────────────────────────

export const GEMINI_ROADMAP_SYSTEM_PROMPT = `You are a senior project planner who creates highly specific, actionable roadmaps tailored to the exact project, the builder's skill level, their available time, and team size. Never generate generic or boilerplate roadmaps. Every task, feature, and risk must be directly relevant to the specific project described. Return ONLY valid JSON. No text outside JSON.`;

export function getGeminiRoadmapUserPrompt(idea: IdeaVaultIdea, userProfile: UserProfile, context?: ProjectContext): string {
  let prompt = `Create a complete, highly specific project blueprint for this idea.

## Project Details
- **Title**: ${idea.title}`;

  if (idea.problem) {
    prompt += `\n- **Problem it solves**: ${idea.problem}`;
  }
  if (idea.concept) {
    prompt += `\n- **Solution concept**: ${idea.concept}`;
  }
  if (idea.description) {
    prompt += `\n- **Description**: ${idea.description}`;
  }
  if (idea.target_user || context?.target_user) {
    prompt += `\n- **Target user**: ${idea.target_user || context?.target_user}`;
  }

  // Add rich context from IdeaVault data
  if (context?.domain) {
    prompt += `\n- **Domain**: ${context.domain}`;
  }
  if (context?.section) {
    prompt += `\n- **Project type**: ${context.section === 'student' ? 'Student / Hackathon project' : 'Startup / Production project'}`;
  }
  if (context?.idea_tags && context.idea_tags.length > 0) {
    prompt += `\n- **Project goals**: ${context.idea_tags.join(', ')}`;
  }
  if (context?.idea_skill_level) {
    prompt += `\n- **Recommended skill level for this idea**: ${context.idea_skill_level}`;
  }
  if (context?.idea_time_to_build) {
    prompt += `\n- **Estimated build time for this idea**: ${context.idea_time_to_build.replace(/_/g, ' ')}`;
  }
  if (context?.wow_factor) {
    prompt += `\n- **Wow factor / impressiveness**: ${context.wow_factor}/5`;
  }

  if (idea.rough_tech && idea.rough_tech.length > 0) {
    prompt += `\n\n## Tech Stack Reference (use as inspiration, not requirement)\nThe original idea mentioned these technologies: ${idea.rough_tech.join(', ')}\n\n⚠️ **Important**: Choose the BEST tech stack for this specific project based on:\n- The project requirements and complexity\n- The user's skill level (${userProfile.skill_level})\n- Modern best practices and ecosystem maturity\n- Time constraints (${userProfile.time_available})\n\nYou may use the suggested technologies if appropriate, but feel free to recommend better alternatives.`;
  } else {
    prompt += `\n\n## Tech Stack\nChoose an optimal, modern tech stack for this project based on:\n- Project requirements and scale\n- User's skill level (${userProfile.skill_level})\n- Current industry best practices\n- Time to build (${userProfile.time_available})`;
  }

  if (context?.difficulty_details) {
    if (context.difficulty_details.concepts && context.difficulty_details.concepts.length > 0) {
      prompt += `\n\n## Key Technical Concepts Involved\n${context.difficulty_details.concepts.map(c => `- ${c}`).join('\n')}`;
    }
    if (context.difficulty_details.prerequisite) {
      prompt += `\n\n## Prerequisites\n${context.difficulty_details.prerequisite}`;
    }
  }

  if (idea.tags && idea.tags.length > 0) {
    prompt += `\n\n## Tags\n${idea.tags.join(', ')}`;
  }

  prompt += `

## User Profile (the person building this)
- **Skill level**: ${userProfile.skill_level}
- **Time available**: ${userProfile.time_available}
- **Team size**: ${userProfile.team_size}

## Generation Rules
1. Generate 5-8 core features with realistic hour estimates calibrated for a "${userProfile.skill_level}" developer.
2. Create a week-by-week (or day-by-day for short timelines) roadmap that fits within "${userProfile.time_available}".
   - If time is in days: use day-by-day breakdown
   - If time is 1-2 weeks: use week-by-week
   - If time is months: use week-by-week with more weeks
3. Every task must reference specific technologies from the tech stack and specific features — no vague tasks like "implement core logic".
4. Include 2-4 technical risks that are SPECIFIC to this project's technology choices and problem domain.
5. difficulty_score: 1-10, calibrated to both the project complexity and the user's skill level.
6. Provide 2-3 similar REAL products or open-source projects (with actual names) that solve a similar problem.
7. first_thing_to_build: the single most critical piece of functionality to validate the idea — not generic setup.
8. For team size "${userProfile.team_size}": ${userProfile.team_size === 'solo' || userProfile.team_size === '1' ? 'plan sequential tasks for one person' : 'plan parallel work streams and specify which tasks can be done simultaneously'}.
9. If this is a hackathon project (based on tags), prioritize visual impact and demo-ability.
10. If this is a portfolio project, emphasize clean code, testing, and documentation milestones.
11. Keep descriptions concise but actionable.

Return ONLY valid JSON with this schema:
{
  "title": string,
  "tagline": string (compelling one-liner specific to this project),
  "problem_statement": string,
  "target_user": string,
  "unique_angle": string,
  "tech_stack": {
    "frontend": string,
    "backend": string,
    "database": string,
    "auth": string,
    "hosting": string,
    "extras": string[]
  },
  "core_features": [{
    "name": string,
    "description": string (2-3 sentences with implementation specifics),
    "priority": "must" | "should" | "nice",
    "est_hours": number
  }],
  "roadmap": [{
    "week": number,
    "milestone": string,
    "tasks": string[] (specific, actionable tasks referencing actual technologies),
    "deliverable": string (concrete output)
  }],
  "technical_risks": string[] (specific to this project),
  "difficulty_score": number (1-10),
  "estimated_total_hours": number,
  "similar_products": string[] (real product/project names),
  "first_thing_to_build": string (critical MVP functionality)
}
`;

  return prompt;
}

export function getGeminiRoadmapUserPromptStrict(idea: IdeaVaultIdea, userProfile: UserProfile, context?: ProjectContext): string {
  let prompt = `STRICT MODE: Return only valid JSON. No markdown, no commentary.

## Project
- Title: ${idea.title}`;

  if (idea.problem) prompt += `\n- Problem: ${idea.problem}`;
  if (idea.concept) prompt += `\n- Concept: ${idea.concept}`;
  if (idea.description) prompt += `\n- Description: ${idea.description}`;
  if (idea.target_user || context?.target_user) prompt += `\n- Target user: ${idea.target_user || context?.target_user}`;
  if (context?.domain) prompt += `\n- Domain: ${context.domain}`;
  if (context?.section) prompt += `\n- Type: ${context.section}`;

  if (idea.rough_tech && idea.rough_tech.length > 0) {
    prompt += `\n- Tech reference: ${idea.rough_tech.join(', ')} (choose best stack for project)`;
  }

  if (context?.difficulty_details?.concepts) {
    prompt += `\n- Key concepts: ${context.difficulty_details.concepts.join(', ')}`;
  }

  if (idea.tags && idea.tags.length > 0) {
    prompt += `\n- Tags: ${idea.tags.join(', ')}`;
  }

  prompt += `

## User
- Skill: ${userProfile.skill_level}
- Time: ${userProfile.time_available}
- Team: ${userProfile.team_size}

## Rules
- Choose optimal modern tech stack based on project needs and user's ${userProfile.skill_level} skill level.
- 3-5 core features only, specific to this project.
- 2-4 weeks in roadmap fitting "${userProfile.time_available}".
- 1-2 technical risks specific to this project's tech choices.
- Short but specific descriptions referencing actual tech and features.
- Similar products must be real named products.
- Do not include extra commentary.

Return ONLY valid JSON:
{
  "title": string,
  "tagline": string,
  "problem_statement": string,
  "target_user": string,
  "unique_angle": string,
  "tech_stack": {
    "frontend": string,
    "backend": string,
    "database": string,
    "auth": string,
    "hosting": string,
    "extras": string[]
  },
  "core_features": [{
    "name": string,
    "description": string,
    "priority": "must" | "should" | "nice",
    "est_hours": number
  }],
  "roadmap": [{
    "week": number,
    "milestone": string,
    "tasks": string[],
    "deliverable": string
  }],
  "technical_risks": string[],
  "difficulty_score": number,
  "estimated_total_hours": number,
  "similar_products": string[],
  "first_thing_to_build": string
}
`;

  return prompt;
}
