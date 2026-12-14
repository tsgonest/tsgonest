/** Contact info for the OpenAPI document. */
export interface OpenAPIContact {
  name?: string;
  url?: string;
  email?: string;
}

/** License info for the OpenAPI document. */
export interface OpenAPILicense {
  name: string;
  url?: string;
}

/** Server info for the OpenAPI document. */
export interface OpenAPIServer {
  url: string;
  description?: string;
}

/** Security scheme for the OpenAPI document. */
export interface OpenAPISecurityScheme {
  type: string;
  scheme?: string;
  bearerFormat?: string;
  in?: string;
  name?: string;
  description?: string;
}

/** Tag with an optional description for the OpenAPI document. */
export interface OpenAPITag {
  name: string;
  description?: string;
}

/** TypeScript SDK generation settings. */
export interface SDKConfig {
  /** Output directory for generated SDK (default: "./sdk"). */
  output?: string;
  /** Path to OpenAPI JSON input (defaults to openapi.output). */
  input?: string;
}

/** Per-output SDK generation settings. */
export interface SDKOutputConfig {
  /** SDK output directory for this OpenAPI output. */
  output: string;
  /** Emit TypeScript enum declarations instead of string literal unions. */
  tsEnums?: boolean;
  /**
   * How endpoint code is emitted (default: "functions").
   * - "functions": one async function per endpoint.
   * - "compact": a route table per controller plus one shared invoker. Same public API and types, much smaller bundles.
   */
  emit?: "functions" | "compact";
}

/**
 * Per-output OpenAPI configuration.
 * Used in array mode for generating multiple OpenAPI documents from a single build.
 */
export interface OpenAPIOutputConfig {
  /** Logical name for this output (e.g., "public", "internal"). Used with --name flag. */
  name?: string;
  /** Output path for the generated OpenAPI document. Empty string disables generation. */
  output: string;
  /** Controller filters specific to this output. Overrides top-level controllers config. */
  controllers?: {
    include?: string[];
    exclude?: string[];
  };
  /** Only include routes matching at least one of these tags. */
  includeTags?: string[];
  /** Exclude routes matching any of these tags. */
  excludeTags?: string[];
  /** Per-output SDK generation. When set, SDK is generated from this output's OpenAPI spec. */
  sdk?: SDKOutputConfig;
  /** API title for the OpenAPI info section. */
  title?: string;
  /** API version for the OpenAPI info section. */
  version?: string;
  /** API description for the OpenAPI info section. */
  description?: string;
  /** Contact info for the OpenAPI info section. */
  contact?: OpenAPIContact;
  /** License info for the OpenAPI info section. */
  license?: OpenAPILicense;
  /** Server list for the OpenAPI document. */
  servers?: OpenAPIServer[];
  /** Named security schemes for the OpenAPI document. */
  securitySchemes?: Record<string, OpenAPISecurityScheme>;
  /**
   * Global security requirements applied to all operations.
   * Routes with @public JSDoc opt out.
   * @example [{ bearer: [] }]
   */
  security?: Array<Record<string, string[]>>;
  /** Tag descriptions for the OpenAPI document. Tags referenced by controllers are auto-collected. */
  tags?: OpenAPITag[];
  /** URL to the API terms of service. */
  termsOfService?: string;
}

/** API versioning settings. */
export interface VersioningConfig {
  /** Versioning strategy: "URI" (default), "HEADER", "MEDIA_TYPE", "CUSTOM". */
  type: string;
  /** Default version (e.g., "1"). */
  defaultVersion?: string;
  /** URI version prefix (default: "v"). */
  prefix?: string;
}

/**
 * Configuration for tsgonest.
 */
export interface TsgonestConfig {
  /** Controller file discovery patterns. */
  controllers?: {
    /** Glob patterns for controller files to include. */
    include?: string[];
    /** Glob patterns for files to exclude. */
    exclude?: string[];
  };

  /** Code transformation settings. */
  transforms?: {
    /** Generate validation companion files. */
    validation?: boolean;
    /** Generate serialization companion files. */
    serialization?: boolean;
    /** Generate Standard Schema v1 wrappers for 60+ framework interop. */
    standardSchema?: boolean;
    /**
     * Controls the level of runtime type checking applied to controller return
     * values before they are serialized into JSON.
     *
     * - `"guard"` **(default)** — Runs a lightweight `is<Type>()` boolean check
     *   before calling `serialize<Type>()`. Throws a `TypeError` on mismatch.
     *   Near-zero overhead on the happy path (no error object allocation).
     *
     * - `"safe"` — Runs the full `validate<Type>()` check, which collects
     *   every validation error into an array. Throws a `TypeError` with a
     *   `.errors` property containing detailed diagnostics. Useful during
     *   development or when you need precise error reporting.
     *
     * - `"none"` — Skips all runtime checks and calls `serialize<Type>()`
     *   directly. Maximum performance, but if the return value doesn't match
     *   the declared type the serialized JSON may be malformed.
     *
     * @default "guard"
     */
    responseSerializer?: 'guard' | 'safe' | 'none';
    /** Glob patterns for source files to generate companions for (e.g., ["src/**\/*.dto.ts"]). */
    include?: string[];
    /** Type name patterns to exclude from codegen (e.g., "Legacy*", "SomeInternalDto"). */
    exclude?: string[];
  };

  /**
   * OpenAPI document generation settings.
   * Accepts a single output config (backward-compatible) or an array for multiple outputs.
   * Omit or set output to "" to disable generation.
   *
   * @example Single output:
   * ```ts
   * openapi: { output: "dist/openapi.json", title: "My API" }
   * ```
   *
   * @example Multiple outputs:
   * ```ts
   * openapi: [
   *   { name: "public", output: "dist/public-api.json", includeTags: ["public"] },
   *   { name: "internal", output: "dist/internal-api.json" },
   * ]
   * ```
   */
  openapi?: OpenAPIOutputConfig | OpenAPIOutputConfig[];

  /** TypeScript SDK generation settings. */
  sdk?: SDKConfig;

  /** NestJS-specific settings. */
  nestjs?: {
    /** Global route prefix (e.g., "api"). */
    globalPrefix?: string;
    /** API versioning settings. */
    versioning?: VersioningConfig;
  };

  /** Entry point name without extension (default: "main"). */
  entryFile?: string;
  /** Source root directory (default: "src"). */
  sourceRoot?: string;
  /** Runtime to use for the dev command: "node" (default) or "bun". */
  runtime?: 'node' | 'bun';
  /** Delete output directory before build (like --clean). */
  deleteOutDir?: boolean;
  /** Enable "rs" manual restart in dev mode. */
  manualRestart?: boolean;
}

/**
 * Type-safe config helper for tsgonest.config.ts.
 * Provides autocomplete and validation for the config object.
 *
 * @example
 * ```ts
 * import { defineConfig } from "@tsgonest/runtime";
 *
 * export default defineConfig({
 *   controllers: {
 *     include: ["src/**\/*.controller.ts"],
 *   },
 *   transforms: {
 *     validation: true,
 *     serialization: true,
 *   },
 *   openapi: {
 *     output: "dist/openapi.json",
 *   },
 * });
 * ```
 */
export function defineConfig(config: TsgonestConfig): TsgonestConfig {
  return config;
}
