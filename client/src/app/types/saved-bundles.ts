import { SearchHit } from "./api";
import { StixObject } from "./stix";

export interface SavedBundle {
  name: string;
  owner?: string;
  user?: string;
  bundle: StixObject[];
  reportNo?: number;
  tlp?: string;
  created?: string;
  modified?: string;
  submissionID?: string;
  publicationServer?: string;
  publicationRoot?: string;
  publicationStatus?: string;
  internal_status?: string;
  new_version_objects?: string[];
  "@created_timestamp"?: string;
}
export type ProfileBundle = SearchHit<SavedBundle>;
export type SelectedBundle = SavedBundle | ProfileBundle;
export type BundleDestination = "local" | "profile";
export interface SavedBundleEvent {
  status: "save" | "load";
  bundle: SelectedBundle;
  name: string;
  destination: BundleDestination;
  isNew?: boolean;
  isChangingName?: boolean;
}
export function savedBundleSource(bundle: SelectedBundle): SavedBundle {
  return "_source" in bundle ? bundle._source : bundle;
}
export interface SavedBundleMutation {
  status?: number;
  message?: string;
  data: { result?: string; _id?: string };
}
