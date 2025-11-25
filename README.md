![](blog/images/claude-code-router-img.png)

> **NexusCr@ft - Crafting intelligent AI connections**  
> **Customised by VisonCraft3r (powered by AI)**

## 🎯 NexusCr@ft Features

NexusCr@ft is an intelligent AI routing system (specifically made for BMAD) with the following features:

### CLI Model Management

Manage models and providers directly from the terminal with `ccr model`:

```shell
ccr model
```
![](blog/images/models.gif)

This command provides an interactive interface to:

- View current configuration
- See all configured models (default, background, think, longContext, webSearch, image)
- Switch models: Quickly change which model is used for each router type
- Add new models: Add models to existing providers
- Create new providers: Set up complete provider configurations including:
   - Provider name and API endpoint
   - API key
   - Available models
   - Transformer configuration with support for:
     - Multiple transformers (openrouter, deepseek, gemini, etc.)
     - Transformer options (e.g., maxtoken with custom limits)
     - Provider-specific routing (e.g., OpenRouter provider preferences)

The CLI tool validates all inputs and provides helpful prompts to guide you through the configuration process, making it easy to manage complex setups without editing JSON files manually.

### Project Management BMAD

The UI includes a powerful **Project Management** feature that allows you to:

- **Add Projects**: Scan directories for Claude Code agent files (`.md` files in `.claude/agents/` or `.bmad/bmm/agents/` directories)
- **List Projects**: View all registered projects with their detected agents
- **Assign Models to Agents**: Set specific models for each agent through the UI
- **Delete Projects**: Remove projects and automatically clean up CCR tags from agent files

**How it works:**

1. **Adding a Project**: 
   - Click "Add Project" in the UI
   - Enter the project directory path (e.g., `/Users/username/my-project`)
   - CCR automatically scans for agent files and registers them

2. **Agent Detection**:
   - CCR looks for `.md` files in:
     - `.claude/agents/` directory
     - `.bmad/bmm/agents/` directory
   - Each agent file is assigned a unique ID and tracked in `~/.claude-code-router/projects.json`

3. **Model Assignment**:
   - Select an agent from the project list
   - Choose a model from the dropdown (or set to "default" to use router defaults)
   - The assignment is saved both in `projects.json` and embedded in the agent's `.md` file as `<!-- CCR-AGENT-MODEL: provider,model -->`
   
   > **⚠️ Important Note on CLI Models**: CLI models (`cli-codex`, `cli-gemini`) are command-line execution tools, not AI assistants. They **cannot** activate or role-play personas. CLI models are designed for executing code/commands, not for persona-based conversations. For persona activation, use actual LLM models (e.g., `deepseek,deepseek-reasoner` or other configured models).

4. **Automatic Routing**:
   - When you activate an agent in Claude Code, CCR detects the agent ID from the system prompt
   - The router automatically selects the assigned model for that agent
   - Model assignments are cached per session for performance

5. **Cleanup**:
   - When you delete a project, CCR automatically removes all `CCR-AGENT-ID` and `CCR-AGENT-MODEL` tags from the agent files

**Example Agent File Structure:**

After adding a project and assigning a model, your agent file will look like:

```markdown
# My Agent

This is my agent persona...

<!-- CCR-AGENT-ID: 550e8400-e29b-41d4-a716-446655440000 -->
<!-- CCR-AGENT-MODEL: deepseek,deepseek-reasoner -->
```

**Model Identity in Responses:**

When an agent with an assigned model is active, the model will automatically report its identity at the start of responses:

```
[CCR: Active Agent: 550e8400-e29b-41d4-a716-446655440000 (deepseek,deepseek-reasoner)]

Your response here...
```

This makes it easy to verify that the correct model is being used for each agent.

#### CLI Models and Persona Activation

**Important Limitation**: CLI models (`cli-codex`, `cli-gemini`) are command-line execution tools, not AI assistants. They **cannot** activate or role-play personas because:

- CLI tools execute code/commands directly
- They don't understand persona instructions or activation steps
- They don't maintain conversational context or role-play behavior

**When to Use CLI Models:**
- Code execution tasks
- Running scripts and commands
- Tool execution within workflows
- Direct command-line operations

**When to Use LLM Models:**
- Persona activation and role-playing
- Conversational interactions
- Complex reasoning tasks
- Following multi-step activation instructions

For BMAD persona activation, always use actual LLM models (e.g., `deepseek,deepseek-reasoner` or other configured models).

#### Using CLI Agents in BMAD Workflows

While CLI agents cannot activate personas, they can be strategically used within BMAD workflows for specific execution tasks. Based on the [BMAD Method framework](https://github.com/bmad-code-org/BMAD-METHOD), here are practical integration points:

**1. Workflow Handler Execution**
BMAD workflows use `exec="path/to/file.md"` handlers to execute files. CLI agents can execute these when the content is command-line instructions:

```markdown
<!-- In a BMAD agent file -->
<menu>
  <item name="Run Tests" exec="scripts/run-tests.md" />
  <item name="Build Project" exec="scripts/build.md" />
</menu>
```

When these menu items are triggered, if the assigned model is `cli-codex` or `cli-gemini`, the CLI agent will execute the commands in those files.

**2. Tool Execution in Workflow Steps**
During the **Implementation** phase, BMAD workflows often need to run development tools:

- **Code Analysis**: Run linters, type checkers, or static analysis tools
- **Testing**: Execute test suites via CLI commands
- **Build/Deploy**: Run build scripts and deployment commands
- **Code Generation**: Execute code generation scripts

**3. Hybrid Approach: LLM + CLI**
The optimal BMAD workflow uses both:

- **LLM Models** for persona agents (Analyst, Architect, Developer, PM, etc.) that need to:
  - Understand context and requirements
  - Follow activation instructions
  - Make decisions and provide guidance
  - Role-play their specialized persona

- **CLI Agents** for execution tasks that:
  - Run specific commands or scripts
  - Execute build/test/deploy operations
  - Perform automated tool execution
  - Handle direct command-line operations

**Example BMAD Workflow Structure:**
```yaml
# .bmad/bmm/workflows/implementation.yaml
steps:
  - name: "Code Review"
    agent: "developer"  # Uses LLM model (e.g., deepseek,deepseek-reasoner)
    action: "review_code"
    
  - name: "Run Linter"
    agent: "cli-executor"  # Uses cli-codex
    exec: "npm run lint"
    
  - name: "Run Tests"
    agent: "cli-executor"  # Uses cli-codex
    exec: "npm test"
    
  - name: "Architecture Review"
    agent: "architect"  # Uses LLM model
    action: "review_architecture"
```

**4. BMAD Menu Handler Integration**
BMAD agents have menu systems with handlers. CLI agents can be assigned to specific menu items that require command execution:

```markdown
<!-- In .bmad/bmm/agents/dev.md -->
<menu>
  <item name="Run Tests" exec="scripts/test.sh" model="cli-codex" />
  <item name="Code Review" workflow="workflows/review.yaml" model="deepseek,deepseek-reasoner" />
</menu>
```

**Best Practices:**
- Use **LLM models** for all persona-based agents (Analyst, Architect, Developer, PM, UX Designer, etc.)
- Use **CLI agents** only for specific execution tasks within workflows
- Assign CLI models to menu items or workflow steps that explicitly need command execution
- Keep persona activation and conversational interactions on LLM models

The router automatically routes to the appropriate agent type based on the model assignment, enabling seamless integration of both LLM and CLI capabilities within BMAD workflows.

### Activate Command (Environment Variables Setup)

The `activate` command allows you to set up environment variables globally in your shell, enabling you to use the `claude` command directly or integrate NexusCr@ft with applications built using the Agent SDK.

To activate the environment variables, run:

```shell
eval "$(ccr activate)"
```

This command outputs the necessary environment variables in shell-friendly format, which are then set in your current shell session. After activation, you can:

- **Use `claude` command directly**: Run `claude` commands without needing to use `ccr code`. The `claude` command will automatically route requests through NexusCr@ft.
- **Integrate with Agent SDK applications**: Applications built with the Anthropic Agent SDK will automatically use the configured router and models.

The `activate` command sets the following environment variables:

- `ANTHROPIC_AUTH_TOKEN`: API key from your configuration
- `ANTHROPIC_BASE_URL`: The local router endpoint (default: `http://127.0.0.1:3456`)
- `NO_PROXY`: Set to `127.0.0.1` to prevent proxy interference
- `DISABLE_TELEMETRY`: Disables telemetry
- `DISABLE_COST_WARNINGS`: Disables cost warnings
- `API_TIMEOUT_MS`: API timeout from your configuration

> **Note**: Make sure the NexusCr@ft service is running (`ccr start`) before using the activated environment variables. The environment variables are only valid for the current shell session. To make them persistent, you can add `eval "$(ccr activate)"` to your shell configuration file (e.g., `~/.zshrc` or `~/.bashrc`).

---

## ✨ Features

- **Model Routing**: Route requests to different models based on your needs (e.g., background tasks, thinking, long context).
- **Multi-Provider Support**: Supports various model providers like OpenRouter, DeepSeek, Ollama, Gemini, Volcengine, and SiliconFlow.
- **Request/Response Transformation**: Customize requests and responses for different providers using transformers.
- **Dynamic Model Switching**: Switch models on-the-fly within Claude Code using the `/model` command.
- **GitHub Actions Integration**: Trigger Claude Code tasks in your GitHub workflows.
- **Plugin System**: Extend functionality with custom transformers.

## 🚀 Getting Started

### 1. Installation

First, ensure you have [Claude Code](https://docs.anthropic.com/en/docs/claude-code/quickstart) installed:

```shell
npm install -g @anthropic-ai/claude-code
```

Then, install NexusCr@ft:

```shell
npm install -g @musistudio/claude-code-router
```

### 2. Start the Server

Start the NexusCr@ft server:

```shell
ccr start
```

### 3. Set Up Agents Using the UI

The easiest way to configure NexusCr@ft is through the web UI, which makes it simple to set up agents and assign models.

#### Launch the UI

```shell
ccr ui
```

This opens a web-based interface in your browser where you can manage everything visually.

![UI](/blog/images/ui.png)

#### Set Up Your Projects and Agents

1. **Add Your Project**: 
   - Click "Add Project" in the UI
   - Enter your project directory path (e.g., `/Users/username/my-project`)
   - The UI automatically scans for agent files in `.claude/agents/` or `.bmad/bmm/agents/` directories

2. **Configure Providers and Models**:
   - Go to the "Providers" section
   - Add your API providers (OpenRouter, DeepSeek, etc.) with their API keys
   - Add models for each provider

3. **Assign Models to Agents**:
   - Select a project from your project list
   - Choose an agent
   - Assign a specific model from the dropdown
   - The model assignment is automatically saved and will be used when that agent is active

4. **Configure Router Settings**:
   - Set default models for different scenarios (background, thinking, long context, etc.)
   - All changes are saved automatically

#### Start Using Claude Code

Once your agents are set up, start Claude Code with the router:

```shell
ccr code
```

When you activate an agent in Claude Code, it will automatically use the model you assigned in the UI. The active agent and model are displayed at the start of each response for verification.

> **Note**: After making changes in the UI, you may need to restart the service:
> ```shell
> ccr restart
> ```

### 4. Advanced Configuration

For advanced users who prefer manual configuration, you can edit the `~/.claude-code-router/config.json` file directly. For more details, you can refer to `config.example.json`.

#### Configuration File Structure

The `config.json` file has several key sections:

- **`PROXY_URL`** (optional): You can set a proxy for API requests, for example: `"PROXY_URL": "http://127.0.0.1:7890"`.
- **`LOG`** (optional): You can enable logging by setting it to `true`. When set to `false`, no log files will be created. Default is `true`.
- **`LOG_LEVEL`** (optional): Set the logging level. Available options are: `"fatal"`, `"error"`, `"warn"`, `"info"`, `"debug"`, `"trace"`. Default is `"debug"`.
- **Logging Systems**: NexusCr@ft uses two separate logging systems:
  - **Server-level logs**: HTTP requests, API calls, and server events are logged using pino in the `~/.claude-code-router/logs/` directory with filenames like `ccr-*.log`
  - **Application-level logs**: Routing decisions and business logic events are logged in `~/.claude-code-router/claude-code-router.log`
- **`APIKEY`** (optional): You can set a secret key to authenticate requests. When set, clients must provide this key in the `Authorization` header (e.g., `Bearer your-secret-key`) or the `x-api-key` header. Example: `"APIKEY": "your-secret-key"`.
- **`HOST`** (optional): You can set the host address for the server. If `APIKEY` is not set, the host will be forced to `127.0.0.1` for security reasons to prevent unauthorized access. Example: `"HOST": "0.0.0.0"`.
- **`NON_INTERACTIVE_MODE`** (optional): When set to `true`, enables compatibility with non-interactive environments like GitHub Actions, Docker containers, or other CI/CD systems. This sets appropriate environment variables (`CI=true`, `FORCE_COLOR=0`, etc.) and configures stdin handling to prevent the process from hanging in automated environments. Example: `"NON_INTERACTIVE_MODE": true`.
- **`Providers`**: Used to configure different model providers.
- **`Router`**: Used to set up routing rules. `default` specifies the default model, which will be used for all requests if no other route is configured.
- **`API_TIMEOUT_MS`**: Specifies the timeout for API calls in milliseconds.

#### Environment Variable Interpolation

NexusCr@ft supports environment variable interpolation for secure API key management. You can reference environment variables in your `config.json` using either `$VAR_NAME` or `${VAR_NAME}` syntax:

```json
{
  "OPENAI_API_KEY": "$OPENAI_API_KEY",
  "GEMINI_API_KEY": "${GEMINI_API_KEY}",
  "Providers": [
    {
      "name": "openai",
      "api_base_url": "https://api.openai.com/v1/chat/completions",
      "api_key": "$OPENAI_API_KEY",
      "models": ["gpt-5", "gpt-5-mini"]
    }
  ]
}
```

This allows you to keep sensitive API keys in environment variables instead of hardcoding them in configuration files. The interpolation works recursively through nested objects and arrays.

#### Claude Code 2.0+ Compatibility

NexusCr@ft is fully compatible with **Claude Code 2.0.49** and later versions. Starting from Claude Code 2.0, the `--settings` flag expects a file path instead of inline JSON. NexusCr@ft automatically handles this change.

**Automatic Version Detection:**

By default, CCR detects your Claude Code version and uses the appropriate method:

- **Claude Code 2.0+**: Creates temporary settings files
- **Claude Code 1.x**: Uses inline JSON (legacy mode)
- **Unknown version**: Defaults to file-based approach

**Manual Configuration (Optional):**

You can override automatic detection in your `config.json`:

```json
{
  "SETTINGS_MODE": "auto",
  "CLEANUP_TEMP_SETTINGS": true
}
```

**`SETTINGS_MODE` Options:**

| Value | Description | Use Case |
|-------|-------------|----------|
| `"auto"` | Automatically detect version (default) | Recommended for all users |
| `"file"` | Force file-based settings | Claude Code 2.0+, or if auto-detection fails |
| `"inline"` | Force inline JSON settings | Claude Code 1.x, or testing backward compatibility |
| `"env-only"` | Skip --settings flag entirely | Troubleshooting, minimal setup |

**`CLEANUP_TEMP_SETTINGS` Options:**

| Value | Description |
|-------|-------------|
| `true` (default) | Automatically delete temp files after execution |
| `false` | Keep temp files for debugging (in `/tmp` or `%TEMP%`) |

**Troubleshooting:**

- **Status line not appearing?**
  1. Check that `StatusLine.enabled: true` in your config
  2. Verify Claude Code version: `claude --version`
  3. Try forcing file mode: `"SETTINGS_MODE": "file"`
  4. Check CCR logs: `tail -f ~/.claude-code-router/claude-code-router.log`

- **"Failed to create temp settings file" error?**
  - Ensure `/tmp` (or `%TEMP%` on Windows) is writable
  - Check disk space: `df -h /tmp`
  - Try env-only mode: `"SETTINGS_MODE": "env-only"`

### 5. CLI Model Management

> **Note**: This is a custom feature. See the [Custom Version Features](#-custom-version-features) section above for detailed documentation.

For users who prefer terminal-based workflows, you can use the interactive CLI model selector with `ccr model`. See the custom features section for complete documentation.

### 6. Activate Command (Environment Variables Setup)

> **Note**: This is a custom feature. See the [Custom Version Features](#-custom-version-features) section above for detailed documentation.

The `activate` command allows you to set up environment variables globally in your shell. See the custom features section for complete documentation.

#### Providers

The `Providers` array is where you define the different model providers you want to use. Each provider object requires:

- `name`: A unique name for the provider.
- `api_base_url`: The full API endpoint for chat completions.
- `api_key`: Your API key for the provider.
- `models`: A list of model names available from this provider.
- `transformer` (optional): Specifies transformers to process requests and responses.

#### Transformers

Transformers allow you to modify the request and response payloads to ensure compatibility with different provider APIs.

- **Global Transformer**: Apply a transformer to all models from a provider. In this example, the `openrouter` transformer is applied to all models under the `openrouter` provider.
  ```json
  {
    "name": "openrouter",
    "api_base_url": "https://openrouter.ai/api/v1/chat/completions",
    "api_key": "sk-xxx",
    "models": [
      "google/gemini-2.5-pro-preview",
      "anthropic/claude-sonnet-4",
      "anthropic/claude-3.5-sonnet"
    ],
    "transformer": { "use": ["openrouter"] }
  }
  ```
- **Model-Specific Transformer**: Apply a transformer to a specific model. In this example, the `deepseek` transformer is applied to all models, and an additional `tooluse` transformer is applied only to the `deepseek-chat` model.

  ```json
  {
    "name": "deepseek",
    "api_base_url": "https://api.deepseek.com/chat/completions",
    "api_key": "sk-xxx",
    "models": ["deepseek-chat", "deepseek-reasoner"],
    "transformer": {
      "use": ["deepseek"],
      "deepseek-chat": { "use": ["tooluse"] }
    }
  }
  ```

- **Passing Options to a Transformer**: Some transformers, like `maxtoken`, accept options. To pass options, use a nested array where the first element is the transformer name and the second is an options object.
  ```json
  {
    "name": "siliconflow",
    "api_base_url": "https://api.siliconflow.cn/v1/chat/completions",
    "api_key": "sk-xxx",
    "models": ["moonshotai/Kimi-K2-Instruct"],
    "transformer": {
      "use": [
        [
          "maxtoken",
          {
            "max_tokens": 16384
          }
        ]
      ]
    }
  }
  ```

**Available Built-in Transformers:**

- `Anthropic`:If you use only the `Anthropic` transformer, it will preserve the original request and response parameters(you can use it to connect directly to an Anthropic endpoint).
- `deepseek`: Adapts requests/responses for DeepSeek API.
- `gemini`: Adapts requests/responses for Gemini API.
- `openrouter`: Adapts requests/responses for OpenRouter API. It can also accept a `provider` routing parameter to specify which underlying providers OpenRouter should use. For more details, refer to the [OpenRouter documentation](https://openrouter.ai/docs/features/provider-routing). See an example below:
  ```json
    "transformer": {
      "use": ["openrouter"],
      "moonshotai/kimi-k2": {
        "use": [
          [
            "openrouter",
            {
              "provider": {
                "only": ["moonshotai/fp8"]
              }
            }
          ]
        ]
      }
    }
  ```
- `groq`: Adapts requests/responses for groq API.
- `maxtoken`: Sets a specific `max_tokens` value.
- `tooluse`: Optimizes tool usage for certain models via `tool_choice`.
- `gemini-cli` (experimental): Unofficial support for Gemini via Gemini CLI [gemini-cli.js](https://gist.github.com/musistudio/1c13a65f35916a7ab690649d3df8d1cd).
- `reasoning`: Used to process the `reasoning_content` field.
- `sampling`: Used to process sampling information fields such as `temperature`, `top_p`, `top_k`, and `repetition_penalty`.
- `enhancetool`: Adds a layer of error tolerance to the tool call parameters returned by the LLM (this will cause the tool call information to no longer be streamed).
- `cleancache`: Clears the `cache_control` field from requests.
- `vertex-gemini`: Handles the Gemini API using Vertex authentication.
- `chutes-glm` Unofficial support for GLM 4.5 model via Chutes [chutes-glm-transformer.js](https://gist.github.com/vitobotta/2be3f33722e05e8d4f9d2b0138b8c863).
- `qwen-cli` (experimental): Unofficial support for qwen3-coder-plus model via Qwen CLI [qwen-cli.js](https://gist.github.com/musistudio/f5a67841ced39912fd99e42200d5ca8b).
- `rovo-cli` (experimental): Unofficial support for gpt-5 via Atlassian Rovo Dev CLI [rovo-cli.js](https://gist.github.com/SaseQ/c2a20a38b11276537ec5332d1f7a5e53).

**Custom Transformers:**

You can also create your own transformers and load them via the `transformers` field in `config.json`.

```json
{
  "transformers": [
    {
      "path": "/User/xxx/.claude-code-router/plugins/gemini-cli.js",
      "options": {
        "project": "xxx"
      }
    }
  ]
}
```

#### Router

The `Router` object defines which model to use for different scenarios:

- `default`: The default model for general tasks.
- `background`: A model for background tasks. This can be a smaller, local model to save costs.
- `think`: A model for reasoning-heavy tasks, like Plan Mode.
- `longContext`: A model for handling long contexts (e.g., > 60K tokens).
- `longContextThreshold` (optional): The token count threshold for triggering the long context model. Defaults to 60000 if not specified.
- `webSearch`: Used for handling web search tasks and this requires the model itself to support the feature. If you're using openrouter, you need to add the `:online` suffix after the model name.
- `image` (beta): Used for handling image-related tasks (supported by CCR’s built-in agent). If the model does not support tool calling, you need to set the `config.forceUseImageAgent` property to `true`.

- You can also switch models dynamically in Claude Code with the `/model` command:
`/model provider_name,model_name`
Example: `/model openrouter,anthropic/claude-3.5-sonnet`

#### Custom Router

For more advanced routing logic, you can specify a custom router script via the `CUSTOM_ROUTER_PATH` in your `config.json`. This allows you to implement complex routing rules beyond the default scenarios.

In your `config.json`:

```json
{
  "CUSTOM_ROUTER_PATH": "/User/xxx/.claude-code-router/custom-router.js"
}
```

The custom router file must be a JavaScript module that exports an `async` function. This function receives the request object and the config object as arguments and should return the provider and model name as a string (e.g., `"provider_name,model_name"`), or `null` to fall back to the default router.

Here is an example of a `custom-router.js` based on `custom-router.example.js`:

```javascript
// /User/xxx/.claude-code-router/custom-router.js

/**
 * A custom router function to determine which model to use based on the request.
 *
 * @param {object} req - The request object from Claude Code, containing the request body.
 * @param {object} config - The application's config object.
 * @returns {Promise<string|null>} - A promise that resolves to the "provider,model_name" string, or null to use the default router.
 */
module.exports = async function router(req, config) {
  const userMessage = req.body.messages.find((m) => m.role === "user")?.content;

  if (userMessage && userMessage.includes("explain this code")) {
    // Use a powerful model for code explanation
    return "openrouter,anthropic/claude-3.5-sonnet";
  }

  // Fallback to the default router configuration
  return null;
};
```

##### Subagent Routing

For routing within subagents, you must specify a particular provider and model by including `<CCR-SUBAGENT-MODEL>provider,model</CCR-SUBAGENT-MODEL>` at the **beginning** of the subagent's prompt. This allows you to direct specific subagent tasks to designated models.

**Example:**

```
<CCR-SUBAGENT-MODEL>openrouter,anthropic/claude-3.5-sonnet</CCR-SUBAGENT-MODEL>
Please help me analyze this code snippet for potential optimizations...
```

## Status Line (Beta)
To better monitor the status of claude-code-router at runtime, version v1.0.40 includes a built-in statusline tool, which you can enable in the UI.
![statusline-config.png](/blog/images/statusline-config.png)

The effect is as follows:
![statusline](/blog/images/statusline.png)

## 🤖 GitHub Actions

Integrate NexusCr@ft into your CI/CD pipeline. After setting up [Claude Code Actions](https://docs.anthropic.com/en/docs/claude-code/github-actions), modify your `.github/workflows/claude.yaml` to use the router:

```yaml
name: Claude Code

on:
  issue_comment:
    types: [created]
  # ... other triggers

jobs:
  claude:
    if: |
      (github.event_name == 'issue_comment' && contains(github.event.comment.body, '@claude')) ||
      # ... other conditions
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: read
      issues: read
      id-token: write
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4
        with:
          fetch-depth: 1

      - name: Prepare Environment
        run: |
          curl -fsSL https://bun.sh/install | bash
          mkdir -p $HOME/.claude-code-router
          cat << 'EOF' > $HOME/.claude-code-router/config.json
          {
            "log": true,
            "NON_INTERACTIVE_MODE": true,
            "OPENAI_API_KEY": "${{ secrets.OPENAI_API_KEY }}",
            "OPENAI_BASE_URL": "https://api.deepseek.com",
            "OPENAI_MODEL": "deepseek-chat"
          }
          EOF
        shell: bash

      - name: Start NexusCr@ft
        run: |
          nohup ~/.bun/bin/bunx @musistudio/claude-code-router@1.0.8 start &
        shell: bash

      - name: Run Claude Code
        id: claude
        uses: anthropics/claude-code-action@beta
        env:
          ANTHROPIC_BASE_URL: http://localhost:3456
        with:
          anthropic_api_key: "any-string-is-ok"
```

> **Note**: When running in GitHub Actions or other automation environments, make sure to set `"NON_INTERACTIVE_MODE": true` in your configuration to prevent the process from hanging due to stdin handling issues.

This setup allows for interesting automations, like running tasks during off-peak hours to reduce API costs.

## 📝 Further Reading

- [Project Motivation and How It Works](blog/en/project-motivation-and-how-it-works.md)
- [Maybe We Can Do More with the Router](blog/en/maybe-we-can-do-more-with-the-route.md)
- [GLM-4.6 Supports Reasoning and Interleaved Thinking](blog/en/glm-4.6-supports-reasoning.md)

## the original creator of the Claude code Router

Original Claude Code Router Custom : https://github.com/musistudio/claude-code-router 