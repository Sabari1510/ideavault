import { NextRequest, NextResponse } from 'next/server';
import { IdeaVaultIdea, IdeaState, UserProfile, ProjectRoadmap, ProjectContext } from '@/types/idea';
import { callGemini, parseGeminiJSON } from '@/lib/ai/gemini';
import { GEMINI_ROADMAP_SYSTEM_PROMPT, getGeminiRoadmapUserPrompt, getGeminiRoadmapUserPromptStrict } from '@/lib/ai/prompts';

interface RoadmapRequest {
  idea?: IdeaVaultIdea;
  finalIdea?: IdeaState;
  userProfile: UserProfile;
  projectContext?: ProjectContext;
}

export async function POST(request: NextRequest) {
  let body: RoadmapRequest;
  
  try {
    body = await request.json();
    const { idea, finalIdea, userProfile, projectContext } = body;

    if ((!idea && !finalIdea) || !userProfile) {
      return NextResponse.json(
        { error: 'idea/finalIdea and userProfile are required' },
        { status: 400 }
      );
    }

    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        { error: 'Gemini API key not configured' },
        { status: 500 }
      );
    }

    // Convert IdeaState to IdeaVaultIdea format if needed
    let ideaData: IdeaVaultIdea;
    if (finalIdea) {
      // Convert from brainstorm flow (IdeaState)
      ideaData = {
        id: `brainstorm-${Date.now()}`,
        title: finalIdea.title,
        problem: finalIdea.problem,
        concept: finalIdea.concept,
        rough_tech: [
          finalIdea.tech_stack.frontend,
          finalIdea.tech_stack.backend,
          finalIdea.tech_stack.database,
          ...finalIdea.tech_stack.extra
        ],
      };
    } else {
      // From IdeaVault flow
      ideaData = idea!;
    }

    const userPrompt = getGeminiRoadmapUserPrompt(ideaData, userProfile, projectContext);
    let response: string;
    let roadmap: ProjectRoadmap;

    try {
      response = await callGemini(GEMINI_ROADMAP_SYSTEM_PROMPT, userPrompt);
      roadmap = parseGeminiJSON<ProjectRoadmap>(response);
    } catch (error) {
      // Check if it's a quota error
      const errorMessage = error instanceof Error ? error.message : String(error);
      if (errorMessage.includes('RESOURCE_EXHAUSTED') || errorMessage.includes('429')) {
        // Immediately return fallback for quota errors
        console.log('Quota exceeded, returning fallback roadmap');
        roadmap = buildFallbackRoadmap(ideaData, userProfile, 'AI quota reached. Please try again later.');
      } else {
        // Try strict prompt for other errors
        try {
          const strictPrompt = getGeminiRoadmapUserPromptStrict(ideaData, userProfile, projectContext);
          response = await callGemini(GEMINI_ROADMAP_SYSTEM_PROMPT, strictPrompt);
          roadmap = parseGeminiJSON<ProjectRoadmap>(response);
        } catch (finalError) {
          roadmap = buildFallbackRoadmap(ideaData, userProfile, 'AI service error. Showing a quick fallback roadmap.');
        }
      }
    }

    const normalized: ProjectRoadmap = {
      title: roadmap.title || ideaData.title,
      tagline: roadmap.tagline || '',
      problem_statement: roadmap.problem_statement || ideaData.problem || '',
      target_user: roadmap.target_user || ideaData.target_user || 'General users',
      unique_angle: roadmap.unique_angle || '',
      tech_stack: {
        // Trust Gemini's tech stack recommendations, only use defaults if nothing provided
        frontend: roadmap.tech_stack?.frontend || 'React',
        backend: roadmap.tech_stack?.backend || 'Node.js',
        database: roadmap.tech_stack?.database || 'PostgreSQL',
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
      technical_risks: Array.isArray(roadmap.technical_risks) ? roadmap.technical_risks : [],
      difficulty_score: roadmap.difficulty_score || 5,
      estimated_total_hours: roadmap.estimated_total_hours || 40,
      similar_products: Array.isArray(roadmap.similar_products) ? roadmap.similar_products : [],
      first_thing_to_build: roadmap.first_thing_to_build || 'Project setup',
    };

    return NextResponse.json({ roadmap: normalized });
  } catch (error) {
    console.error('Gemini roadmap API error:', error);
    const message = error instanceof Error ? error.message : 'Failed to generate roadmap';
    
    // Try to provide a fallback even on error
    if (body && (body.idea || body.finalIdea) && body.userProfile) {
      let ideaData: IdeaVaultIdea;
      if (body.finalIdea) {
        ideaData = {
          id: `brainstorm-${Date.now()}`,
          title: body.finalIdea.title,
          problem: body.finalIdea.problem,
          concept: body.finalIdea.concept,
          rough_tech: [
            body.finalIdea.tech_stack.frontend,
            body.finalIdea.tech_stack.backend,
            body.finalIdea.tech_stack.database,
            ...body.finalIdea.tech_stack.extra
          ],
        };
      } else {
        ideaData = body.idea!;
      }
      const fallback = buildFallbackRoadmap(ideaData, body.userProfile, 'AI quota reached. Please try again later. Showing a dynamic fallback roadmap.');
      return NextResponse.json({ roadmap: fallback });
    }
    
    return NextResponse.json(
      { error: message },
      { status: 500 }
    );
  }
}

function buildFallbackRoadmap(
  idea: IdeaVaultIdea,
  userProfile: UserProfile,
  note?: string
): ProjectRoadmap {
  const tagline = note || `Starter roadmap for ${idea.title} (${userProfile.time_available}).`;
  
  // Extract problem/description dynamically
  const problemStatement = idea.problem || idea.description || idea.concept || `Build ${idea.title} - a solution to help users achieve their goals efficiently.`;
  
  // Dynamic target user
  const targetUser = idea.target_user || 'Developers and end-users looking for efficient solutions';
  
  // Build dynamic tech stack from rough_tech
  const techStack = {
    frontend: idea.rough_tech?.[0] || 'React',
    backend: idea.rough_tech?.[1] || 'Node.js',
    database: idea.rough_tech?.[2] || 'PostgreSQL',
    auth: idea.rough_tech?.find(t => t.toLowerCase().includes('auth')) || 'JWT',
    hosting: idea.rough_tech?.find(t => ['vercel', 'netlify', 'aws', 'heroku'].some(h => t.toLowerCase().includes(h))) || 'Vercel',
    extras: idea.rough_tech?.slice(3) || [],
  };
  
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
  
  // Dynamic core features based on idea title and description
  const ideaLower = (idea.title + ' ' + problemStatement).toLowerCase();
  const features: Array<{ name: string; description: string; priority: 'must' | 'should' | 'nice'; est_hours: number }> = [
    { 
      name: 'Project Setup & Architecture', 
      description: `Initialize ${techStack.frontend} frontend and ${techStack.backend} backend with proper folder structure`, 
      priority: 'must', 
      est_hours: 4 
    },
  ];
  
  // Add dynamic features based on keywords
  if (ideaLower.includes('auth') || ideaLower.includes('user') || ideaLower.includes('login')) {
    features.push({ 
      name: 'User Authentication', 
      description: `Implement secure user registration, login, and session management using ${techStack.auth}`, 
      priority: 'must', 
      est_hours: 8 
    });
  }
  
  if (ideaLower.includes('dashboard') || ideaLower.includes('admin') || ideaLower.includes('panel')) {
    features.push({ 
      name: 'Admin Dashboard', 
      description: 'Build comprehensive dashboard with analytics and management tools', 
      priority: 'should', 
      est_hours: 12 
    });
  }
  
  if (ideaLower.includes('api') || ideaLower.includes('data') || ideaLower.includes('crud')) {
    features.push({ 
      name: 'REST API Development', 
      description: `Create RESTful API endpoints for data management using ${techStack.backend}`, 
      priority: 'must', 
      est_hours: 10 
    });
  }
  
  if (ideaLower.includes('real-time') || ideaLower.includes('websocket') || ideaLower.includes('live')) {
    features.push({ 
      name: 'Real-time Features', 
      description: 'Implement WebSocket connections for live updates and notifications', 
      priority: 'should', 
      est_hours: 8 
    });
  }
  
  if (ideaLower.includes('payment') || ideaLower.includes('subscription') || ideaLower.includes('monetize')) {
    features.push({ 
      name: 'Payment Integration', 
      description: 'Integrate payment gateway (Stripe/PayPal) for transactions', 
      priority: 'should', 
      est_hours: 10 
    });
  }
  
  // Always add UI and testing
  features.push({ 
    name: 'User Interface & UX', 
    description: `Design and implement responsive UI components with ${techStack.frontend}`, 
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
        `Set up ${techStack.frontend} and ${techStack.backend} project`,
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
          'Set up database schema',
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
          `Deploy to ${techStack.hosting}`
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
        `Initialize ${techStack.frontend} frontend`,
        `Set up ${techStack.backend} backend`,
        `Configure ${techStack.database} database`,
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
        `Deploy to ${techStack.hosting} and monitor`
      ],
      deliverable: 'Production-ready application'
    });
  }
  
  // Calculate total hours
  const totalHours = features.reduce((sum, f) => sum + f.est_hours, 0);
  
  // Dynamic difficulty based on features and tech stack
  let difficultyScore = 5;
  if (userProfile.skill_level === 'beginner') difficultyScore = Math.max(3, difficultyScore - 2);
  if (userProfile.skill_level === 'advanced') difficultyScore = Math.min(8, difficultyScore + 1);
  if (features.length > 6) difficultyScore = Math.min(10, difficultyScore + 1);
  if (ideaLower.includes('real-time') || ideaLower.includes('payment')) difficultyScore = Math.min(10, difficultyScore + 1);
  
  // Dynamic technical risks
  const risks: string[] = [];
  if (ideaLower.includes('scale') || ideaLower.includes('large')) {
    risks.push('Scaling under high traffic load');
  }
  if (ideaLower.includes('api') || ideaLower.includes('integration')) {
    risks.push('Third-party API rate limits and dependencies');
  }
  if (ideaLower.includes('real-time')) {
    risks.push('WebSocket connection stability and reconnection logic');
  }
  if (ideaLower.includes('payment')) {
    risks.push('Payment security compliance (PCI-DSS)');
  }
  if (risks.length === 0) {
    risks.push('Data security and privacy compliance', 'Browser compatibility issues');
  }

  return {
    title: idea.title,
    tagline,
    problem_statement: problemStatement,
    target_user: targetUser,
    unique_angle: `Custom ${idea.title} implementation tailored to your needs and timeline`,
    tech_stack: techStack,
    core_features: features,
    roadmap,
    technical_risks: risks,
    difficulty_score: difficultyScore,
    estimated_total_hours: totalHours,
    similar_products: idea.tags?.slice(0, 3).map(tag => `${tag}-related solutions`) || ['Similar solutions exist in the market'],
    first_thing_to_build: `Set up ${techStack.frontend} and ${techStack.backend} development environment with ${techStack.database}`,
  };
}
