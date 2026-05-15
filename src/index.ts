import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';

import {
  createProject,
  createProjectSchema,
  listProjects,
  getProject,
  getProjectSchema,
} from './tools/projects.js';

import {
  addWorkSession,
  addWorkSessionSchema,
  listWorkSessions,
  listWorkSessionsSchema,
  deleteWorkSession,
  deleteWorkSessionSchema,
} from './tools/workSessions.js';

import {
  addKmEntry,
  addKmEntrySchema,
  listKmEntries,
  listKmEntriesSchema,
  deleteKmEntry,
  deleteKmEntrySchema,
} from './tools/kmEntries.js';

import {
  attachPhoto,
  attachPhotoSchema,
  listPhotos,
  listPhotosSchema,
} from './tools/photos.js';

import {
  generatePdfReport,
  generatePdfReportSchema,
} from './tools/reports.js';

const server = new Server(
  {
    name: 'construction-tracker-mcp',
    version: '1.0.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Tool definitions
const tools: Tool[] = [
  // Project tools
  {
    name: 'create_project',
    description: 'Create a new construction project with name, address, and optional geolocation.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Project name' },
        address: { type: 'string', description: 'Project address' },
        lat: { type: 'number', description: 'Latitude (optional)' },
        lng: { type: 'number', description: 'Longitude (optional)' },
      },
      required: ['name', 'address'],
    },
  },
  {
    name: 'list_projects',
    description: 'List all construction projects.',
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'get_project',
    description: 'Get a project by ID with statistics (total hours, total km, total cost).',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'number', description: 'Project ID' },
      },
      required: ['id'],
    },
  },

  // Work session tools
  {
    name: 'add_work_session',
    description: 'Add a work session to a project. Hours and total cost are calculated automatically.',
    inputSchema: {
      type: 'object',
      properties: {
        project_id: { type: 'number', description: 'Project ID' },
        date: { type: 'string', description: 'Date in YYYY-MM-DD format' },
        start_time: { type: 'string', description: 'Start time in HH:MM format (24h)' },
        end_time: { type: 'string', description: 'End time in HH:MM format (24h)' },
        hourly_rate_eur: { type: 'number', description: 'Hourly rate in EUR' },
        notes: { type: 'string', description: 'Optional notes' },
      },
      required: ['project_id', 'date', 'start_time', 'end_time', 'hourly_rate_eur'],
    },
  },
  {
    name: 'list_work_sessions',
    description: 'List work sessions, optionally filtered by project and date range.',
    inputSchema: {
      type: 'object',
      properties: {
        project_id: { type: 'number', description: 'Filter by project ID (optional)' },
        date_from: { type: 'string', description: 'Start date filter YYYY-MM-DD (optional)' },
        date_to: { type: 'string', description: 'End date filter YYYY-MM-DD (optional)' },
      },
      required: [],
    },
  },
  {
    name: 'delete_work_session',
    description: 'Delete a work session by ID.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'number', description: 'Work session ID' },
      },
      required: ['id'],
    },
  },

  // Km entry tools
  {
    name: 'add_km_entry',
    description: 'Add a kilometer entry for travel to/from a project. Total cost is calculated automatically.',
    inputSchema: {
      type: 'object',
      properties: {
        project_id: { type: 'number', description: 'Project ID' },
        date: { type: 'string', description: 'Date in YYYY-MM-DD format' },
        km: { type: 'number', description: 'Kilometers driven' },
        rate_per_km_eur: { type: 'number', description: 'Rate per kilometer in EUR' },
        description: { type: 'string', description: 'Optional description' },
      },
      required: ['project_id', 'date', 'km', 'rate_per_km_eur'],
    },
  },
  {
    name: 'list_km_entries',
    description: 'List kilometer entries, optionally filtered by project and date range.',
    inputSchema: {
      type: 'object',
      properties: {
        project_id: { type: 'number', description: 'Filter by project ID (optional)' },
        date_from: { type: 'string', description: 'Start date filter YYYY-MM-DD (optional)' },
        date_to: { type: 'string', description: 'End date filter YYYY-MM-DD (optional)' },
      },
      required: [],
    },
  },
  {
    name: 'delete_km_entry',
    description: 'Delete a kilometer entry by ID.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'number', description: 'Km entry ID' },
      },
      required: ['id'],
    },
  },

  // Photo tools
  {
    name: 'attach_photo',
    description: 'Attach a photo to a project or work session. Accepts a file path or base64-encoded image.',
    inputSchema: {
      type: 'object',
      properties: {
        project_id: { type: 'number', description: 'Project ID' },
        work_session_id: { type: 'number', description: 'Work session ID (optional)' },
        file_path: {
          type: 'string',
          description: 'File path to the photo, or base64-encoded image data (data:image/...;base64,...)',
        },
        description: { type: 'string', description: 'Optional description of the photo' },
      },
      required: ['project_id', 'file_path'],
    },
  },
  {
    name: 'list_photos',
    description: 'List all photos attached to a project.',
    inputSchema: {
      type: 'object',
      properties: {
        project_id: { type: 'number', description: 'Project ID' },
      },
      required: ['project_id'],
    },
  },

  // Report tools
  {
    name: 'generate_pdf_report',
    description:
      'Generate a PDF report for a project covering a date range. Returns the output file path.',
    inputSchema: {
      type: 'object',
      properties: {
        project_id: { type: 'number', description: 'Project ID' },
        date_from: { type: 'string', description: 'Report start date YYYY-MM-DD' },
        date_to: { type: 'string', description: 'Report end date YYYY-MM-DD' },
        output_path: {
          type: 'string',
          description: 'Optional custom output file path for the PDF',
        },
      },
      required: ['project_id', 'date_from', 'date_to'],
    },
  },
];

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return { tools };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      // Projects
      case 'create_project': {
        const input = createProjectSchema.parse(args);
        const project = createProject(input);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(project, null, 2),
            },
          ],
        };
      }

      case 'list_projects': {
        const projects = listProjects();
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(projects, null, 2),
            },
          ],
        };
      }

      case 'get_project': {
        const input = getProjectSchema.parse(args);
        const stats = getProject(input.id);
        if (!stats) {
          return {
            content: [{ type: 'text', text: `Project with id ${input.id} not found.` }],
            isError: true,
          };
        }
        return {
          content: [{ type: 'text', text: JSON.stringify(stats, null, 2) }],
        };
      }

      // Work sessions
      case 'add_work_session': {
        const input = addWorkSessionSchema.parse(args);
        const session = addWorkSession(input);
        return {
          content: [{ type: 'text', text: JSON.stringify(session, null, 2) }],
        };
      }

      case 'list_work_sessions': {
        const input = listWorkSessionsSchema.parse(args);
        const sessions = listWorkSessions(input);
        return {
          content: [{ type: 'text', text: JSON.stringify(sessions, null, 2) }],
        };
      }

      case 'delete_work_session': {
        const input = deleteWorkSessionSchema.parse(args);
        const deleted = deleteWorkSession(input.id);
        return {
          content: [
            {
              type: 'text',
              text: deleted
                ? `Work session ${input.id} deleted successfully.`
                : `Work session ${input.id} not found.`,
            },
          ],
        };
      }

      // Km entries
      case 'add_km_entry': {
        const input = addKmEntrySchema.parse(args);
        const entry = addKmEntry(input);
        return {
          content: [{ type: 'text', text: JSON.stringify(entry, null, 2) }],
        };
      }

      case 'list_km_entries': {
        const input = listKmEntriesSchema.parse(args);
        const entries = listKmEntries(input);
        return {
          content: [{ type: 'text', text: JSON.stringify(entries, null, 2) }],
        };
      }

      case 'delete_km_entry': {
        const input = deleteKmEntrySchema.parse(args);
        const deleted = deleteKmEntry(input.id);
        return {
          content: [
            {
              type: 'text',
              text: deleted
                ? `Km entry ${input.id} deleted successfully.`
                : `Km entry ${input.id} not found.`,
            },
          ],
        };
      }

      // Photos
      case 'attach_photo': {
        const input = attachPhotoSchema.parse(args);
        const photo = attachPhoto(input);
        return {
          content: [{ type: 'text', text: JSON.stringify(photo, null, 2) }],
        };
      }

      case 'list_photos': {
        const input = listPhotosSchema.parse(args);
        const photos = listPhotos(input.project_id);
        return {
          content: [{ type: 'text', text: JSON.stringify(photos, null, 2) }],
        };
      }

      // Reports
      case 'generate_pdf_report': {
        const input = generatePdfReportSchema.parse(args);
        const outputPath = await generatePdfReport(input);
        return {
          content: [
            {
              type: 'text',
              text: `PDF report generated successfully.\nOutput: ${outputPath}`,
            },
          ],
        };
      }

      default:
        return {
          content: [{ type: 'text', text: `Unknown tool: ${name}` }],
          isError: true,
        };
    }
  } catch (error) {
    const message = error instanceof z.ZodError
      ? `Validation error: ${error.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join(', ')}`
      : error instanceof Error
        ? error.message
        : String(error);

    return {
      content: [{ type: 'text', text: `Error: ${message}` }],
      isError: true,
    };
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Construction Tracker MCP server running on stdio');
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
