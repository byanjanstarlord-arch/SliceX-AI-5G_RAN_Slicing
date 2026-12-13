export type SliceId = "URLLC" | "eMBB" | "mMTC";
export type AllocatorName = "static" | "dynamic" | "slicex_ai";
export type LinkState = "ALIVE" | "DEGRADED" | "LOST" | "UNCOVERED";

export interface SliceProfile {
  slice_id: SliceId;
  display_name: string;
  service_type: string;
  project_priority: number;
  sst: number;
  five_qi: number;
  arp_priority: number;
  arp_preempt_capable: boolean;
  arp_preempt_vulnerable: boolean;
  target_delay_ms: number;
  max_tolerable_delay_ms: number;
  target_reliability: number;
  guaranteed_min_mbps: number;
  max_allocation_mbps: number;
  static_share: number;
  propagation_baseline_ms: number;
  buffer_limit_mbit: number;
  traffic_profile: string;
}

export interface CityZone {
  zone_id: string;
  name: string;
  zone_type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  home_towers: string[];
  population: number;
  active_share: number;
  streams_4k: number;
  iot_devices: number;
  reports_per_s: number;
  ambulances: number;
  tod_curve: number[];
  is_synthetic: boolean;
}

export interface BaseStation {
  station_id: string;
  name: string;
  x: number;
  y: number;
  nominal_capacity_mbps: number;
  capacity_factor: number;
  coverage_radius_m: number;
  noisy_neighbour: boolean;
  active: boolean;
  zone_id?: string | null;
}

export interface ScenarioEvent {
  event_id: string;
  event_type:
    | "ambulance_burst"
    | "streaming_burst"
    | "iot_burst"
    | "population_surge"
    | "tower_damage"
    | "tower_failure"
    | "noisy_neighbour";
  target_zone_id?: string | null;
  target_tower_id?: string | null;
  start_tick: number;
  ramp_ticks: number;
  end_tick?: number | null;
  parameter_deltas: Record<string, number>;
  description: string;
}

export interface Scenario {
  scenario_id: string;
  name: string;
  mode: "city" | "cell";
  version: number;
  description: string;
  duration_ticks: number;
  start_hour: number;
  seed: number;
  events: ScenarioEvent[];
}

export interface DecisionRecord {
  decision_id: string;
  tick: number;
  simulated_time: string;
  zone_id: string;
  tower_id: string;
  usable_capacity_mbps?: number;
  event_detected: {
    label: string;
    confidence: number;
    probabilities: Record<string, number>;
    model_version: string;
    is_fallback: boolean;
    inference_duration_ms: number;
  };
  forecast: {
    source: string;
    quantiles: Record<SliceId, Record<string, number>>;
  };
  risk_target: {
    targets_mbps: Record<SliceId, number>;
    reasons: Record<SliceId, string>;
  };
  previous_allocation: Record<SliceId, number>;
  lp_allocation: {
    raw_allocation_mbps: Record<SliceId, number>;
    lp_status: string;
    objective_value: number | null;
    objective_terms: Record<string, number>;
    slack: Record<string, Record<SliceId, number>>;
    solve_time_ms: number;
  };
  safety_action: Record<string, any>;
  final_allocation: Record<SliceId, number>;
  steering_action?: Record<string, any> | null;
  outcome: {
    urllc_p95_delay_ms: number;
    urllc_loss_pct: number;
    embb_delivered_mbps: number;
    mmtc_delivered_mbps: number;
    sla_ok: boolean;
  };
  explanation: string;
}

export interface CityTowerTick {
  tower_id: string;
  usable_capacity_mbps: number;
  capacity_factor: number;
  raw_demand_mbps: Record<SliceId, number>;
  effective_demand_mbps: Record<SliceId, number>;
  allocation_mbps: Record<SliceId, number>;
  raw_lp_allocation_mbps: Record<SliceId, number>;
  forecast: Record<SliceId, Record<string, number>>;
  forecast_source: string;
  urllc_p95_delay_ms: number;
  urllc_loss_pct: number;
  embb_delivered_mbps: number;
  mmtc_delivered_mbps: number;
  backlog_mbit: Record<SliceId, number>;
  safety_override: Record<string, any> | null;
  required_floor_mbps?: number;
  feasible: boolean;
}

export interface SteeringActionItem {
  tick: number;
  source_tower_id: string;
  target_tower_id: string;
  steered_mbps: number;
  target_cost_mbps: number;
  source_headroom_before_mbps?: number;
  source_headroom_after_mbps?: number;
  target_headroom_before_mbps?: number;
  target_headroom_after_mbps?: number;
  reason: string;
}

export interface CityTimelineTick {
  tick: number;
  simulated_time: string;
  hour_of_day: number;
  emergency_declared: boolean;
  ambulance_sla_ok: boolean | null;
  reassociations: Array<{
    zone_id: string;
    failed_tower_id: string;
    target_towers: string[];
    reassigned_share: number;
  }>;
  steering_actions: SteeringActionItem[];
  zones: Record<
    string,
    {
      zone_id: string;
      tick: number;
      ambulances: number;
      worst_urllc_delay_ms: number;
      worst_urllc_loss_pct: number;
      sla_ok: boolean;
      detected_event: string;
      true_event: string;
      serving_towers: string[];
      primary_slice?: SliceId;
      slice_demand_mbps?: number;
      slice_allocated_mbps?: number;
      slice_steered_mbps?: number;
      slice_unmet_mbps?: number;
      slice_outage?: boolean;
      slice_active?: boolean;
    }
  >;
  towers: Record<string, CityTowerTick>;
}

export interface CityRunResult {
  run_id: string;
  allocator: AllocatorName;
  scenario_id: string;
  scenario_name: string;
  scenario_version: number;
  seed: number;
  trace_hash: string;
  data_origin: string;
  metrics: Record<string, any>;
  timeline: CityTimelineTick[];
  sla_heatmap: Record<string, Array<{ tick: number; sla_ok: boolean; delay_ms: number; loss_pct: number; ambulances: number; detected_event: string }>>;
  steering_log: any[];
  decision_records: DecisionRecord[];
}

export interface CityComparison {
  comparison_id: string;
  scenario: Scenario;
  zones: CityZone[];
  stations: BaseStation[];
  trace_hash: string;
  data_origin: string;
  offline_label?: string;
  key_moments: Array<{
    tick: number;
    event_id: string;
    event_type: string;
    title: string;
    target_zone_id?: string | null;
    target_tower_id?: string | null;
  }>;
  model_status: {
    classifier_version: string;
    classifier_fallback: boolean;
    forecaster_version: string;
    forecaster_fallback: boolean;
    warnings: string[];
  };
  provenance?: Record<string, any>;
  runs: Record<AllocatorName, CityRunResult>;
}

export interface LabTelemetryFrame {
  schema_version: string;
  session_id: string;
  run_id: string;
  scenario_id: string;
  tick: number;
  simulated_time_s: number;
  wall_clock_utc: string;
  selected_allocator: AllocatorName;
  pre_reservation_enabled: boolean;
  playback_interval_s: number;
  running: boolean;
  towers: BaseStation[];
  ues: Array<{
    ue_id: string;
    device_type: string;
    slice_id: SliceId;
    x: number;
    y: number;
    serving_gnb_id: string | null;
    next_target_gnb_id: string | null;
    route_waypoints: [number, number][];
    route_progress: number;
    link_state: LinkState;
    current_demand_mbps: number;
  }>;
  demand_by_tower: Record<string, Record<SliceId, number>>;
  forecasts: Record<string, Record<SliceId, Record<string, number>>>;
  forecast_source: string;
  fault_state: {
    urllc_burst: boolean;
    embb_surge: boolean;
    mmtc_storm: boolean;
    noisy_neighbour: boolean;
    killed_towers: string[];
  };
  handover_events: Array<{
    ue_id: string;
    source_tower_id: string;
    target_tower_id: string;
    is_ambulance: boolean;
    interruption_ms: number;
    pre_reserved: boolean;
  }>;
  allocators: Record<
    AllocatorName,
    {
      allocator: AllocatorName;
      usable_capacities: Record<string, number>;
      decisions: any[];
      queue_states: any[];
      isolation_leaks: any[];
      events: any[];
      ambulance: {
        ue_id: string;
        serving_gnb_id: string | null;
        next_target_gnb_id: string | null;
        handover_stage: string;
        pre_reserved_mbps: number;
        urllc_p95_delay_ms: number;
        urllc_loss_pct: number;
        link_state: LinkState;
      };
    }
  >;
}
