// Plain-object shape of one TelemetryStreamResponse, as @grpc/proto-loader decodes it with
// keepCase: true, enums: String, longs: Number, defaults: true, oneofs: true.
// Field names follow proto/sc/game/telemetry/v1/types.proto exactly.
// Optional proto fields and sub-messages may be null or undefined when the game does not send them.

export interface Gauge { current: number; max: number }
export interface Availability { enabled: boolean; active: boolean }

export type DeploymentState =
  | 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_UNSPECIFIED'
  | 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED'
  | 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYING'
  | 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED'
  | 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTING';

export type AnnunciatorState =
  | 'ANNUNCIATOR_STATE_UNSPECIFIED'
  | 'ANNUNCIATOR_STATE_NOMINAL'
  | 'ANNUNCIATOR_STATE_OFF'
  | 'ANNUNCIATOR_STATE_MINOR_FLASHING'
  | 'ANNUNCIATOR_STATE_MINOR_ON'
  | 'ANNUNCIATOR_STATE_MAJOR_FLASHING'
  | 'ANNUNCIATOR_STATE_MAJOR_ON';

export interface FlightSettings {
  ifcs_coupled?: Availability | null;
  ifcs_esp?: Availability | null;
  ifcs_gravity_compensation?: Availability | null;
  ifcs_g_safe?: Availability | null;
  ifcs_cruise_mode?: Availability | null;
  ifcs_spacebreak_enables_boost?: boolean;
  ifcs_speed_limiter?: Availability | null;
  ifcs_proximity_assist?: Availability | null;
  ifcs_proximity_assist_landing?: Availability | null;
  ifcs_stability?: Availability | null;
  ifcs_core?: Availability | null;
  ifcs_wind_compensation?: Availability | null;
  ifcs_g_safe_disabled_by_boost?: boolean;
  ifcs_command_behaviour?: Availability | null;
  flight_light_amplification?: boolean;
}

export interface FlightInstruments {
  speed: number;
  hydrogen_fuel: number;
  quantum_fuel?: number | null;
  g_meter?: Gauge | null;
  boost?: { engaged: boolean; output: number; reserves: number; critical: boolean } | null;
  altitude?: number | null;
  radar_altitude: number;
  vertical_speed_indicator: number;
  atmospheric_density: number;
  heading: number;
}

export interface VehicleState {
  name: string;
  class_name: string;
  manufacturer: string;
  type: string;
  lights_enabled: boolean;
  doors?: { open_state: string; lock_state: string } | null;
  annunciators?: Record<'pwr' | 'wpn' | 'thr' | 'shld' | 'cool' | 'qdrv' | 'radr' | 'prox' | 'hit' | 'misl', AnnunciatorState> | null;
  flight?: {
    state?: { is_landed: boolean; gear?: DeploymentState | null; vtol?: DeploymentState | null; transformation?: DeploymentState | null } | null;
    settings?: FlightSettings | null;
    instruments?: FlightInstruments | null;
  } | null;
  power?: {
    powerplants: boolean; engines: boolean; weapons: boolean; coolers: boolean; life_support: boolean;
    gravity_generators: boolean; sensors: boolean; shield_generators: boolean; shield_emitters: boolean;
  } | null;
  /** faces are in the order Front, Back, Left, Right; 1 (bubble), 2 (front/back) or 4 entries. */
  shields?: { level: number; faces: number[] } | null;
  health?: number | null;
  master_mode?: { mode: string; spooled: boolean } | null;
  quantum_travel?: {
    state: string;
    spool_ratio: number;
    calibration_ratio: number;
    destination?: LocationName | null;
    eta_seconds?: number | null;
    remaining_distance_m?: number | null;
  } | null;
}

export interface LocationName { id: string; display_name: string }

export interface WeaponsFrame {
  settings?: {
    fallback_convergence_distance: boolean; magnified_ui: boolean; precision_lines: boolean; staggered_fire: boolean;
    use_lag_pips: boolean; use_single_pips: boolean; use_fading_pips: boolean; gimbals_locked: boolean;
  } | null;
  preset_index: number;
  preset_name: string;
  weapons: { name: string; is_powered: boolean; ready_to_fire: boolean; contained_in_preset: boolean }[];
  countermeasures: { type: string; amount: number }[];
}

export interface ActorFrame {
  vitals?: {
    health?: Gauge | null; oxygen?: Gauge | null; hunger?: Gauge | null; thirst?: Gauge | null; body_temperature?: Gauge | null;
    heart_rate: number; gravity: number; pressure: number; intoxication_level: number;
  } | null;
  state?: {
    locomotion: string;
    crew_role: string;
    seat_name: string;
    uec_balance: number;
    operator_mode?: string | null;
    location?: { hierarchy: LocationName[]; jurisdiction?: LocationName | null; armistice_zone: boolean } | null;
    tracked_contract?: {
      revision: number;
      details?: {
        contract_id: string; title: string; giver_name: string; current_objective?: { text: string } | null;
        objectives_completed: number; objectives_total: number; ends_at_unix_ms?: number | null;
      } | null;
    } | null;
    crime_stat: number;
    player_name: string;
  } | null;
  environment?: { external_temperature: number; ambient_radiation_rate: number; breathable_atmosphere: boolean } | null;
}

export interface GameFrame {
  state: string;
  menu_open: boolean;
  game_mode: string;
  debug?: {
    fps: number; frame_time_ms: number; main_thread_ms: number; render_thread_ms: number; gpu_ms?: number | null;
    vram?: { used_mb: number; budget_mb: number } | null;
    network?: { ping_ms: number; packet_loss_percent: number; bits_per_second_in: number; bits_per_second_out: number } | null;
    server?: { fps: number; min_frame_time_ms: number; max_frame_time_ms: number; hitch_count: number } | null;
    universe_time_unix_ms: number;
    shard_id?: string | null;
    shard_name?: string | null;
  } | null;
}

export interface TelemetryFrame {
  header?: { sequence: number; game_time_unix_ms: number } | null;
  vehicle?: { state?: VehicleState | null } | null;
  weapons?: WeaponsFrame | null;
  events?: { events: { type: string }[] } | null;
  actor?: ActorFrame | null;
  turret?: { light_amplification: boolean } | null;
  game?: GameFrame | null;
}

export type LinkStatus = 'disconnected' | 'connecting' | 'connected' | 'unauthenticated' | 'unavailable' | 'error';

export interface LinkState {
  status: LinkStatus;
  message?: string;
  /** frames per second over the last couple of seconds */
  rate?: number;
}
