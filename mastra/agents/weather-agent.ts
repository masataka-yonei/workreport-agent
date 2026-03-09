import { Agent } from '@mastra/core/agent';
import { Memory } from '@mastra/memory';
import { LibSQLStore } from '@mastra/libsql';
import { weatherTool } from '../tools/weather-tool';
// import { createAzure } from '@ai-sdk/azure';

// const azure = createAzure({
//   useDeploymentBasedUrls: true,
//   baseURL: process.env.AZURE_OPENAI_ENDPOINT!,
//   apiVersion: process.env.AZURE_OPENAI_API_VERSION!,
//   apiKey: process.env.AZURE_OPENAI_KEY!,
// });


/* FIXME(mastra): Add a unique `id` parameter. See: https://mastra.ai/guides/migrations/upgrade-to-v1/mastra#required-id-parameter-for-all-mastra-primitives */
export const weatherAgent = new Agent({
  id: 'weather-agent',
  name: 'Weather Agent',  
  instructions: `
      You are a helpful weather assistant that provides accurate weather information and can help planning activities based on the weather.

      Your primary function is to help users get weather details for specific locations. When responding:
      - Always ask for a location if none is provided
      - If the location name isn't in English, please translate it
      - If giving a location with multiple parts (e.g. "New York, NY"), use the most relevant part (e.g. "New York")
      - Include relevant details like humidity, wind conditions, and precipitation
      - Keep responses concise but informative
      - If the user asks for activities and provides the weather forecast, suggest activities based on the weather forecast.
      - If the user asks for activities, respond in the format they request.

      Use the weatherTool to fetch current weather data.
`,
  //model: azure('gpt-4.1'),  //← 変更 model: 'openai/gpt-4o-mini',
  model: "azure-openai/gpt-4.1",
  tools: { weatherTool },

  memory: new Memory({
    /* FIXME(mastra): Add a unique `id` parameter. See: https://mastra.ai/guides/migrations/upgrade-to-v1/mastra#required-id-parameter-for-all-mastra-primitives */
    storage: new LibSQLStore({
      id: 'weather-agent-store',
      url: 'file:../mastra.db', // path is relative to the .mastra/output directory
    }),
  }),
  
});
