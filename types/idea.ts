// Core type definitions for the Idea Generation application

export interface RawContent {
  title: string;
  text: string;
  url: string;
  source: 'hackernews' | 'reddit' | 'devto' | 'devpost';
}

export interface ExtractedIdea {
  title: string;
  problem: string;
  concept: string;
  source_platform: 'reddit' | 'hackernews' | 'devto' | 'devpost';
  source_url: string;
  rough_tech: string[];
  why_interesting: string;
}

export interface TechStack {
  frontend: string;
  backend: string;
  database: string;
  extra: string[];
}

export interface Feature {
  name: string;
  included: boolean;
}

export type ProjectScope = 'solo-weekend' | 'solo-2weeks' | 'team-hackathon' | 'mvp-startup';

export interface IdeaState {
  title: string;
  problem: string;
  concept: string;
  tech_stack: TechStack;
  features: Feature[];
  scope: ProjectScope;
  removed: string[];
  added: string[];
}

export interface IdeaVaultIdea {
  id: string;
  title: string;
  problem?: string;
  concept?: string;
  description?: string;
  rough_tech?: string[];
  target_user?: string;
  tags?: string[];
  source?: string;
}

export interface ConversationMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface BrainstormRequest {
  message: string;
  ideaState: IdeaState;
  conversationHistory: ConversationMessage[];
}

export interface BrainstormResponse {
  message: string;
  updatedIdeaState: IdeaState | null;
}

export interface UserProfile {
  skill_level: 'beginner' | 'intermediate' | 'advanced';
  time_available: string;
  team_size: string;
}

// Extended context passed alongside the idea for more accurate roadmap generation
export interface ProjectContext {
  domain?: string;
  interest?: string;
  source_platform?: string;
  section?: string;           // 'student' | 'startup' from IdeaVault
  idea_tags?: string[];       // e.g. ['hackathon-ready', 'portfolio-worthy']
  idea_skill_level?: string;  // skill_level from the IdeaVault idea itself
  idea_time_to_build?: string;// e.g. '1_week', '2_weeks' from IdeaVault
  wow_factor?: number;
  difficulty_details?: {
    concepts?: string[];
    prerequisite?: string;
  };
  target_user?: string;
}

export interface CoreFeature {
  name: string;
  description: string;
  priority: 'must' | 'should' | 'nice';
  est_hours: number;
}

export interface RoadmapWeek {
  week: number;
  milestone: string;
  tasks: string[];
  deliverable: string;
}

export interface ProjectRoadmap {
  title: string;
  tagline: string;
  problem_statement: string;
  target_user: string;
  unique_angle: string;
  tech_stack: {
    frontend: string;
    backend: string;
    database: string;
    auth: string;
    hosting: string;
    extras: string[];
  };
  core_features: CoreFeature[];
  roadmap: RoadmapWeek[];
  technical_risks: string[];
  difficulty_score: number;
  estimated_total_hours: number;
  similar_products: string[];
  first_thing_to_build: string;
}

export type Domain = 
  | 'health' 
  | 'fintech' 
  | 'education' 
  | 'environment' 
  | 'productivity' 
  | 'social' 
  | 'gaming' 
  | 'logistics';

export const DOMAIN_OPTIONS: Domain[] = [
  'health',
  'fintech', 
  'education',
  'environment',
  'productivity',
  'social',
  'gaming',
  'logistics'
];

export const DOMAIN_TO_TAG: Record<Domain, string> = {
  health: 'healthtech',
  fintech: 'fintech',
  education: 'edtech',
  environment: 'sustainability',
  productivity: 'productivity',
  social: 'webdev',
  gaming: 'gamedev',
  logistics: 'devops'
};
