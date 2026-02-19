// API route for generating project roadmap with Claude

import { NextRequest, NextResponse } from 'next/server';
import { IdeaState, UserProfile, ProjectRoadmap, ProjectContext } from '@/types/idea';
import { callClaude, parseClaudeJSON } from '@/lib/ai/claude';
import { ROADMAP_SYSTEM_PROMPT, getRoadmapUserPrompt } from '@/lib/ai/prompts';

interface RoadmapRequest {
  finalIdea: IdeaState;
  userProfile: UserProfile;
  projectContext?: ProjectContext;
}

export async function POST(request: NextRequest) {
  try {
    const body: RoadmapRequest = await request.json();
    const { finalIdea, userProfile, projectContext } = body;

    if (!finalIdea || !userProfile) {
      return NextResponse.json(
        { error: 'finalIdea and userProfile are required' },
        { status: 400 }
      );
    }

    if (!process.env.ANTHROPIC_API_KEY) {
      return NextResponse.json(
        { error: 'Anthropic API key not configured' },
        { status: 500 }
      );
    }

    const userPrompt = getRoadmapUserPrompt(finalIdea, userProfile, projectContext);
    const response = await callClaude(ROADMAP_SYSTEM_PROMPT, userPrompt);
    
    let roadmap: ProjectRoadmap;
    try {
      roadmap = parseClaudeJSON<ProjectRoadmap>(response);
    } catch (parseError) {
      // If parsing fails, use dynamic fallback
      roadmap = buildFallbackRoadmap(finalIdea, userProfile, 'AI response parsing failed. Showing a dynamic fallback roadmap.');
    }

    // Validate and normalize the response
    const validatedRoadmap: ProjectRoadmap = {
      title: roadmap.title || finalIdea.title,
      tagline: roadmap.tagline || '',
      problem_statement: roadmap.problem_statement || finalIdea.problem,
      target_user: roadmap.target_user || 'General users',
      unique_angle: roadmap.unique_angle || '',
      tech_stack: {
        frontend: roadmap.tech_stack?.frontend || finalIdea.tech_stack.frontend,
        backend: roadmap.tech_stack?.backend || finalIdea.tech_stack.backend,
        database: roadmap.tech_stack?.database || finalIdea.tech_stack.database,
        auth: roadmap.tech_stack?.auth || 'JWT',
        hosting: roadmap.tech_stack?.hosting || 'Vercel',
        extras: roadmap.tech_stack?.extras || [],
      },
      core_features: Array.isArray(roadmap.core_features) 
        ? roadmap.core_features.map((f) => ({
            name: f.name || 'Feature',
            description: f.description || '',
            priority: f.priority || 'should',
            est_hours: f.est_hours || 4,
          }))
        : [],
      roadmap: Array.isArray(roadmap.roadmap)
        ? roadmap.roadmap.map((w) => ({
            week: w.week || 1,
            milestone: w.milestone || '',
            tasks: Array.isArray(w.tasks) ? w.tasks : [],
            deliverable: w.deliverable || '',
          }))
        : [],
      technical_risks: Array.isArray(roadmap.technical_risks) 
        ? roadmap.technical_risks 
        : [],
      difficulty_score: roadmap.difficulty_score || 5,
      estimated_total_hours: roadmap.estimated_total_hours || 40,
      similar_products: Array.isArray(roadmap.similar_products) 
        ? roadmap.similar_products 
        : [],
      first_thing_to_build: roadmap.first_thing_to_build || 'Project setup',
    };

    return NextResponse.json({ roadmap: validatedRoadmap });
  } catch (error) {
    console.error('Roadmap API error:', error);
    
    // Try to provide a dynamic fallback instead of just erroring out
    try {
      const body: RoadmapRequest = await request.json();
      if (body.finalIdea && body.userProfile) {
        const fallback = buildFallbackRoadmap(body.finalIdea, body.userProfile, 'AI service unavailable. Showing a dynamic fallback roadmap.');
        return NextResponse.json({ roadmap: fallback });
      }
    } catch {
      // If we can't even build fallback, return error
    }
    
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to generate roadmap' },
      { status: 500 }
    );
  }
}

function buildFallbackRoadmap(
  finalIdea: IdeaState,
  userProfile: UserProfile,
  note?: string
): ProjectRoadmap {
  const tagline = note || `Starter roadmap for ${finalIdea.title} (${userProfile.time_available}).`;
  
  // Extract problem/description dynamically
  const problemStatement = finalIdea.problem || `Build ${finalIdea.title} - a solution to help users achieve their goals efficiently.`;
  
  // Parse time available to determine roadmap length
  const timeMatch = userProfile.time_available.match(/(\d+)\s*(day|week|month)/i);
  const timeValue = timeMatch ? parseInt(timeMatch[1]) : 2;
  const timeUnit = timeMatch ? timeMatch[2].toLowerCase() : 'week';
  
  // Calculate weeks based on time available
  let totalWeeks = 3;
  if (timeUnit === 'day') {
    totalWeeks = Math.max(1, Math.ceil(timeValue / 7));
  } else if (timeUnit === 'week') {
    totalWeeks = timeValue;
  } else if (timeUnit === 'month') {
    totalWeeks = timeValue * 4;
  }
  totalWeeks = Math.min(Math.max(totalWeeks, 1), 12); // Between 1-12 weeks
  
  // Dynamic core features based on idea state
  const ideaLower = (finalIdea.title + ' ' + problemStatement + ' ' + finalIdea.concept).toLowerCase();
  const features: Array<{ name: string; description: string; priority: 'must' | 'should' | 'nice'; est_hours: number }> = [
    { 
      name: 'Project Setup & Architecture', 
      description: `Initialize ${finalIdea.tech_stack.frontend} frontend and ${finalIdea.tech_stack.backend} backend with proper folder structure`, 
      priority: 'must', 
      est_hours: 4 
    },
  ];
  
  // Add features based on the features array from brainstorming
  const includedFeatures = finalIdea.features.filter(f => f.included);
  includedFeatures.forEach((feature, idx) => {
    features.push({
      name: feature.name,
      description: `Implement ${feature.name} functionality as refined during brainstorming`,
      priority: idx < 3 ? 'must' : 'should',
      est_hours: idx < 3 ? 12 : 8,
    });
  });
  
  // Add standard features
  if (!features.some(f => f.name.toLowerCase().includes('auth'))) {
    features.push({ 
      name: 'User Authentication', 
      description: `Implement secure user registration, login, and session management`, 
      priority: 'must', 
      est_hours: 8 
    });
  }
  
  features.push({ 
    name: 'User Interface & UX', 
    description: `Design and implement responsive UI components with ${finalIdea.tech_stack.frontend}`, 
    priority: 'must', 
    est_hours: 14 
  });
  
  features.push({ 
    name: 'Testing & Quality Assurance', 
    description: 'Write unit tests, integration tests, and perform bug fixes', 
    priority: 'should', 
    est_hours: 8 
  });
  
  // Generate dynamic roadmap based on total weeks
  const roadmap: Array<{ week: number; milestone: string; tasks: string[]; deliverable: string }> = [];
  
  if (totalWeeks === 1) {
    roadmap.push({
      week: 1,
      milestone: 'Rapid MVP Development',
      tasks: [
        `Set up ${finalIdea.tech_stack.frontend} and ${finalIdea.tech_stack.backend} project`,
        'Build core functionality',
        'Create basic UI',
        'Quick deployment'
      ],
      deliverable: 'Working prototype'
    });
  } else if (totalWeeks === 2) {
    roadmap.push(
      {
        week: 1,
        milestone: 'Foundation & Core Features',
        tasks: [
          'Initialize project with tech stack',
          `Set up ${finalIdea.tech_stack.database} database schema`,
          'Build main features',
          'Create UI components'
        ],
        deliverable: 'Functional core features'
      },
      {
        week: 2,
        milestone: 'Polish & Deploy',
        tasks: [
          'Add authentication and security',
          'Implement remaining features',
          'Testing and bug fixes',
          'Deploy to production'
        ],
        deliverable: 'Production-ready application'
      }
    );
  } else {
    // Week 1: Setup
    roadmap.push({
      week: 1,
      milestone: 'Project Setup & Planning',
      tasks: [
        `Initialize ${finalIdea.tech_stack.frontend} frontend`,
        `Set up ${finalIdea.tech_stack.backend} backend`,
        `Configure ${finalIdea.tech_stack.database} database`,
        'Define data models and API structure'
      ],
      deliverable: 'Development environment ready'
    });
    
    // Middle weeks: Core development
    const middleWeeks = totalWeeks - 2;
    for (let i = 0; i < middleWeeks; i++) {
      const weekNum = i + 2;
      if (i === 0) {
        roadmap.push({
          week: weekNum,
          milestone: 'Core Feature Development',
          tasks: [
            'Implement main business logic',
            'Build API endpoints',
            'Create database operations',
            'Start UI development'
          ],
          deliverable: 'Working backend APIs'
        });
      } else if (i === middleWeeks - 1) {
        roadmap.push({
          week: weekNum,
          milestone: 'Feature Completion',
          tasks: [
            'Complete all UI components',
            'Integrate frontend with backend',
            'Add authentication and authorization',
            'Implement error handling'
          ],
          deliverable: 'Fully integrated application'
        });
      } else {
        roadmap.push({
          week: weekNum,
          milestone: `Development Sprint ${i}`,
          tasks: [
            'Continue feature development',
            'Build additional components',
            'Refine user experience',
            'Code review and optimization'
          ],
          deliverable: `Milestone ${i} features complete`
        });
      }
    }
    
    // Final week: Testing & Deployment
    roadmap.push({
      week: totalWeeks,
      milestone: 'Testing, Polish & Deployment',
      tasks: [
        'Write comprehensive tests',
        'Fix bugs and edge cases',
        'Performance optimization',
        'Deploy and monitor production'
      ],
      deliverable: 'Production-ready application'
    });
  }
  
  // Calculate total hours
  const totalHours = features.reduce((sum, f) => sum + f.est_hours, 0);
  
  // Dynamic difficulty based on project scope
  let difficultyScore = 5;
  if (userProfile.skill_level === 'beginner') difficultyScore = Math.max(3, difficultyScore - 2);
  if (userProfile.skill_level === 'advanced') difficultyScore = Math.min(8, difficultyScore + 1);
  if (features.length > 6) difficultyScore = Math.min(10, difficultyScore + 1);
  if (finalIdea.scope === 'mvp-startup') difficultyScore = Math.min(10, difficultyScore + 2);
  
  // Dynamic technical risks
  const risks: string[] = [];
  if (finalIdea.scope === 'mvp-startup' || finalIdea.scope === 'team-hackathon') {
    risks.push('Scaling under high traffic load');
  }
  risks.push('Third-party API rate limits and dependencies');
  if (ideaLower.includes('real-time')) {
    risks.push('WebSocket connection stability and reconnection logic');
  }
  if (ideaLower.includes('payment')) {
    risks.push('Payment security compliance (PCI-DSS)');
  }
  if (risks.length === 1) {
    risks.push('Data security and privacy compliance', 'Browser compatibility issues');
  }

  return {
    title: finalIdea.title,
    tagline,
    problem_statement: problemStatement,
    target_user: 'Developers and end-users seeking efficient solutions',
    unique_angle: `Custom ${finalIdea.title} implementation based on your brainstorming session`,
    tech_stack: {
      frontend: finalIdea.tech_stack.frontend,
      backend: finalIdea.tech_stack.backend,
      database: finalIdea.tech_stack.database,
      auth: 'JWT',
      hosting: 'Vercel',
      extras: finalIdea.tech_stack.extra,
    },
    core_features: features,
    roadmap,
    technical_risks: risks,
    difficulty_score: difficultyScore,
    estimated_total_hours: totalHours,
    similar_products: ['Similar solutions exist in the market'],
    first_thing_to_build: `Set up ${finalIdea.tech_stack.frontend} and ${finalIdea.tech_stack.backend} development environment with ${finalIdea.tech_stack.database}`,
  };
}
