import { Injectable } from "@angular/core";
import { HttpClient, HttpErrorResponse, HttpHeaders } from "@angular/common/http";
import { EnvService } from "@app/env-service/env.service";

@Injectable({
  providedIn: "root",
})
export class IdentifyStixService {
  private static readonly CHUNK_BYTES = 10 * 1024 * 1024;
  private static readonly BINARY_EXTENSIONS = ["pdf", "doc", "docx", "xls", "xlsx", "rtf"];
  public static readonly MAX_OBJECTS = 5000;

  private readonly imxServerUrl = this.envService.imxServerUrl;
  private headers = new HttpHeaders({});

  private readonly postPath = "/identify-stix";
  private readonly postPathVt = "/identify-stix-vt";
  private readonly postFilePath = "/identify-stix-file";

  constructor(
    private readonly httpClient: HttpClient,
    private readonly envService: EnvService,
  ) {}

  public get maxTextBytes(): number {
    return this.envService.getConfig("max_text_upload_size") ?? 250 * 1024 * 1024;
  }

  public get maxBinaryBytes(): number {
    return this.envService.getConfig("max_upload_size") ?? 50 * 1024 * 1024;
  }

  private identifyError(error: unknown): unknown {
    if (error instanceof HttpErrorResponse && typeof error.error?.message === "string") {
      return { status: error.status, message: error.error.message };
    }
    return error;
  }

  public async postIdentifyStix(text: string, signal?: AbortSignal): Promise<unknown> {
    this.headers = this.headers.set("Content-Type", "application/json");
    const body = {
      text: text,
    };

    return new Promise((resolve, reject) => {
      try {
        const sub = this.httpClient
          .post(`${this.imxServerUrl}${this.postPath}`, body, { headers: this.headers })
          .subscribe(
            (data) => resolve(data),
            (error) => resolve(this.identifyError(error)),
          );
        signal?.addEventListener(
          "abort",
          () => {
            sub.unsubscribe();
            resolve({ aborted: true });
          },
          { once: true },
        );
      } catch (e) {
        reject(e);
      }
    });
  }

  /**
   * True when a file upload failed because the document is encrypted and needs a (correct) password.
   * The server reports this only through its error message, e.g. "This PDF is encrypted; supply its password."
   */
  public static isPasswordError(message: string): boolean {
    return /password/i.test(message);
  }

  /** Returns an error message if the file is over the upload limit for its type, otherwise null. */
  public validateUploadSize(file: File): string | null {
    const postfix = file.name.split(".").at(-1)?.toLowerCase() ?? "";
    const isBinary = IdentifyStixService.BINARY_EXTENSIONS.includes(postfix);
    const max = isBinary ? this.maxBinaryBytes : this.maxTextBytes;

    if (file.size <= max) return null;

    const toMb = (bytes: number) => Math.ceil(bytes / (1024 * 1024));
    const kind = isBinary ? "PDF/Office/RTF files" : "text files";
    return `${file.name} is ${toMb(file.size)} MB. The maximum for ${kind} is ${toMb(max)} MB.`;
  }

  /**
   * Parses a text file by sending it to identify-stix in newline-aligned chunks, one request at a time,
   * and merges the results by object id. Chunk text is sent as-is. By default it stops once MAX_OBJECTS
   * unique objects are found and returns { objects, truncated: true, percentRead }. With groupOverLimit,
   * it instead keeps reading the whole file once over MAX_OBJECTS, keeps only IOC values grouped by type
   * (see groupIocsByType) and returns { overLimit: true, iocsByType }. Returns the first error result if
   * any chunk fails, or { aborted: true } if the signal is aborted.
   */
  public async postIdentifyStixChunked(
    file: File,
    onProgress?: (percent: number) => void,
    signal?: AbortSignal,
    groupOverLimit = false,
    chunkBytes = IdentifyStixService.CHUNK_BYTES,
  ): Promise<any> {
    const decoder = new TextDecoder("utf-8");
    const objectsById = new Map<string, any>();
    // Set once over MAX_OBJECTS; full objects are dropped then to keep memory down
    let iocsByType: Map<string, Map<string, any>> | null = null;
    let offset = 0;

    while (offset < file.size) {
      if (signal?.aborted) return { aborted: true };

      let bytes = new Uint8Array(
        await this.readBlobAsArrayBuffer(file.slice(offset, offset + chunkBytes)),
      );

      // Cut at the last newline so no line is split across chunks. A newline byte never occurs
      // inside a multi-byte UTF-8 character, so this never splits a character either.
      if (offset + bytes.length < file.size) {
        const lastNewline = bytes.lastIndexOf(0x0a);
        if (lastNewline > -1) bytes = bytes.subarray(0, lastNewline + 1);
      }
      offset += bytes.length;

      const text = decoder.decode(bytes, { stream: offset < file.size });

      const result: any = await this.postIdentifyStix(text, signal);
      if (signal?.aborted) return { aborted: true };
      if (!result || !result.objects) return result;

      const percentRead = Math.round((offset / file.size) * 100);

      if (iocsByType) {
        this.groupIocsByType(result.objects, iocsByType);
      } else if (groupOverLimit) {
        for (const obj of result.objects) {
          if (!objectsById.has(obj.id)) objectsById.set(obj.id, obj);
        }
        if (objectsById.size > IdentifyStixService.MAX_OBJECTS) {
          iocsByType = this.groupIocsByType(objectsById.values());
          objectsById.clear();
        }
      } else {
        for (const obj of result.objects) {
          if (objectsById.size >= IdentifyStixService.MAX_OBJECTS) break;
          if (!objectsById.has(obj.id)) objectsById.set(obj.id, obj);
        }
        if (objectsById.size >= IdentifyStixService.MAX_OBJECTS && offset < file.size) {
          return { objects: [...objectsById.values()], truncated: true, percentRead };
        }
      }

      onProgress?.(percentRead);
    }

    if (iocsByType) return { overLimit: true, iocsByType };
    return { objects: [...objectsById.values()] };
  }

  /**
   * Groups objects into type -> (dedupe key -> entry). Files become { name?, hashes }; every other
   * type becomes its identifying string. Entries are deduped by value since object ids aren't always
   * deterministic.
   */
  public groupIocsByType(
    objects: Iterable<any>,
    into = new Map<string, Map<string, any>>(),
  ): Map<string, Map<string, any>> {
    for (const obj of objects) {
      let entry: any;
      let key: string;
      if (obj.type === "file") {
        entry = obj.name ? { name: obj.name, hashes: obj.hashes } : { hashes: obj.hashes };
        key = JSON.stringify(entry);
      } else {
        entry = this.iocValue(obj);
        key = entry;
      }

      if (!into.has(obj.type)) into.set(obj.type, new Map());
      into.get(obj.type)!.set(key, entry);
    }
    return into;
  }

  /**
   * Removes duplicate matches, keeping order and the first occurrence. Non-file objects are deduped by
   * type and case-insensitive value, since object ids aren't always deterministic (e.g. processes) and
   * chunked uploads merge results by id. A file with only a name or only hashes is dropped when a named
   * file with those hashes exists; files with the same name but different hashes are kept.
   */
  public dedupeObjects<T>(items: T[]): T[] {
    const objects: any[] = items;
    const hasHashes = (obj: any) => obj.hashes && Object.keys(obj.hashes).length > 0;
    const namesWithHashes = new Set<string>();
    const namedHashValues = new Set<string>();
    for (const obj of objects) {
      if (obj.type !== "file" || !obj.name || !hasHashes(obj)) continue;
      namesWithHashes.add(obj.name.toLowerCase());
      for (const hash of Object.values(obj.hashes)) namedHashValues.add(String(hash).toLowerCase());
    }

    const seen = new Set<string>();
    return objects.filter((obj) => {
      let key: string;
      if (obj.type !== "file") {
        key = `${obj.type}|${this.iocValue(obj).toLowerCase()}`;
      } else if (obj.name && hasHashes(obj)) {
        key = `file|${obj.name.toLowerCase()}|${JSON.stringify(obj.hashes).toLowerCase()}`;
      } else if (obj.name) {
        if (namesWithHashes.has(obj.name.toLowerCase())) return false;
        key = `file|${obj.name.toLowerCase()}`;
      } else if (hasHashes(obj)) {
        if (
          Object.values(obj.hashes).every((hash) => namedHashValues.has(String(hash).toLowerCase()))
        )
          return false;
        key = `file||${JSON.stringify(obj.hashes).toLowerCase()}`;
      } else {
        key = `file|${obj.id}`;
      }

      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  private iocValue(obj: any): string {
    return String(obj.value ?? obj.path ?? obj.key ?? obj.pid ?? obj.number ?? obj.name ?? obj.id);
  }

  /** Builds the downloadable JSON of IOCs grouped by type. */
  public buildIocJson(iocsByType: Map<string, Map<string, any>>, sourceName: string): Blob {
    const counts: Record<string, number> = {};
    const iocs: Record<string, any[]> = {};
    let total = 0;
    for (const [type, entries] of iocsByType) {
      counts[type] = entries.size;
      iocs[type] = [...entries.values()];
      total += entries.size;
    }

    const json = { source: sourceName, generated: new Date().toISOString(), total, counts, iocs };
    return new Blob([JSON.stringify(json, null, 2)], { type: "application/json" });
  }

  private readBlobAsArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
    return new Promise((resolve, reject) => {
      const fileReader = new FileReader();
      fileReader.onload = () => resolve(fileReader.result as ArrayBuffer);
      fileReader.onerror = () => reject(fileReader.error);
      fileReader.readAsArrayBuffer(blob);
    });
  }

  public async postIdentifyStixFile(
    formData: FormData,
    fileName: string,
    password?: string,
  ): Promise<unknown> {
    this.headers = this.headers.delete("Content-Type");
    let body = formData;
    if (password !== undefined) {
      body = new FormData();
      formData.forEach((value, key) => body.append(key, value));
      body.set("password", password);
    }

    return new Promise((resolve, reject) => {
      try {
        this.httpClient
          .put(`${this.imxServerUrl}${this.postFilePath}/${encodeURIComponent(fileName)}`, body, {
            headers: this.headers,
          })
          .subscribe(
            (data) => resolve(data),
            (error) => resolve(this.identifyError(error)),
          );
      } catch (e) {
        reject(e);
      }
    });
  }

  public async postIdentifyStixVirusTotal(text: string): Promise<unknown> {
    this.headers = this.headers.set("Content-Type", "application/json");
    const body = {
      text: text,
    };

    return new Promise((resolve, reject) => {
      try {
        this.httpClient
          .post(`${this.imxServerUrl}${this.postPathVt}`, body, { headers: this.headers })
          .subscribe(
            (data) => resolve(data),
            (error) => resolve(this.identifyError(error)),
          );
      } catch (e) {
        reject(e);
      }
    });
  }
}
