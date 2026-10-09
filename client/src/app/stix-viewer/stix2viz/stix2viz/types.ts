import type { DataSet } from "vis-network/standalone";

export interface GraphNode {
  id: string;
  label: string;
}
export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
}
export type StixContent = Map<string, unknown>;
export type StixObjectMap = Map<string, StixContent>;
export type GraphData = [DataSet<GraphNode>, DataSet<GraphEdge>, StixObjectMap];
export interface GraphClickEvent {
  nodes: string[];
  edges: string[];
}
export interface StixView {
  legendData: [Map<string, string>, string];
  destroy(): void;
  selectNode(id: string): void;
  toggleStixType(type: string): void;
}
export interface GraphView extends StixView {
  on(event: "click", callback: (event: GraphClickEvent) => void): void;
}
export interface ListView extends StixView {
  on(event: "click", callback: (event: MouseEvent) => void): void;
}
export type GraphConfig = Record<string, unknown>;
export interface VisualizationModule {
  makeGraphData(content: unknown, config?: GraphConfig | null): GraphData;
  makeGraphView(
    container: HTMLElement,
    nodes: DataSet<GraphNode>,
    edges: DataSet<GraphEdge>,
    objects: StixObjectMap,
    config?: GraphConfig | null,
  ): GraphView;
  makeListView(
    container: HTMLElement,
    nodes: DataSet<GraphNode>,
    edges: DataSet<GraphEdge>,
    objects: StixObjectMap,
    config?: GraphConfig | null,
  ): ListView;
}
