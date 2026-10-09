import Dexie, { Table } from "dexie";
import { EnvService } from "./env-service/env.service";
import { SavedBundle } from "./types/saved-bundles";

export type { SavedBundle } from "./types/saved-bundles";

export interface ItemBeingEdited {
  id?: number;
  stixObject: any;
  createdAt?: Date;
}

export interface PublishedObject {
  id: string;
  stixObject: any;
  createdAt?: Date;
}

export class AppDB extends Dexie {
  envService?: EnvService;
  imxCache!: Table<any, number>;
  savedBundles!: Table<SavedBundle, number>;
  bundles!: Table<any, number>;
  itemBeingEdited!: Table<ItemBeingEdited, number>;
  publishedObjects!: Table<PublishedObject, string>;

  constructor() {
    super("imx");
    this.version(2).stores({
      savedBundles: "++, &[name+owner]",
      imxCache: "&id, &index",
      bundles: "&publish_time",
      itemBeingEdited: "++",
      publishedObjects: "&id",
    });

    this.on("populate", () => this.populate());
  }

  async populate() {
    const envService = this.envService ?? (await this.wait());
    await envService.wait("default_identity");
    await db.imxCache.add({
      id: envService.getConfigObj("default_identity", "id"),
      index: 1,
      object: envService.getConfig("default_identity"),
    });
  }

  async wait() {
    return new Promise<EnvService>((resolve) => {
      let interval = setInterval(() => {
        if (this.envService) {
          resolve(this.envService);
          clearInterval(interval);
        }
      }, 100);
    });
  }

  async clear() {
    await db.imxCache.clear();
  }

  async saveItemBeingEdited(stixObject: any): Promise<number> {
    return this.itemBeingEdited.put({
      stixObject,
      createdAt: new Date(),
    });
  }

  async getItemBeingEdited(): Promise<any | undefined> {
    const record = await this.itemBeingEdited.toCollection().first();
    return record?.stixObject;
  }

  async clearItemBeingEdited(): Promise<void> {
    await this.itemBeingEdited.clear();
  }

  async savePublishedObject(stixObject: any): Promise<string> {
    return this.publishedObjects.put({
      stixObject,
      id: stixObject.id,
      createdAt: new Date(),
    });
  }

  async getAllPublishedObjects(): Promise<any[]> {
    const records = await this.publishedObjects.toArray();
    return records.map((r) => r.stixObject);
  }

  async clearPublishedObjects(): Promise<void> {
    await this.publishedObjects.clear();
  }
}

export const db = new AppDB();
