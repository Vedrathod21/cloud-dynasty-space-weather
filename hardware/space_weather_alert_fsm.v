// Cloud Dynasty Space Weather Intelligence Observatory
// Team 13 — Advanced Master Logic Design Team
// Synthesizable Verilog-2001 RTL: Combinational Alert Gates, 5-State Sequential FSM & TMR Majority Voter

module tmr_majority_voter (
    input  wire ch_a,
    input  wire ch_b,
    input  wire ch_c,
    output wire voted_out,
    output wire seu_fault
);
    assign voted_out = (ch_a & ch_b) | (ch_b & ch_c) | (ch_a & ch_c);
    assign seu_fault = (ch_a ^ ch_b) | (ch_b ^ ch_c);
endmodule

module space_weather_alert_fsm (
    input  wire       clk,
    input  wire       rst_n,
    input  wire       r_ge_1,
    input  wire       s_ge_1,
    input  wire       g_ge_2,
    input  wire       bz_south,
    input  wire       telemetry_obs,
    input  wire       severe_flag,
    output wire       hf_radio_fade_gate,
    output wire       polar_radiation_gate,
    output wire       gic_grid_watch_gate,
    output wire       spacecraft_safeguard_gate,
    output wire       telemetry_hold_gate,
    output reg  [2:0] state_q
);
    localparam [2:0] S0_NOMINAL_WATCH    = 3'b000;
    localparam [2:0] S1_SOLAR_ELEVATED   = 3'b001;
    localparam [2:0] S2_STORM_ACTIVE     = 3'b010;
    localparam [2:0] S3_SEVERE_SAFEGUARD = 3'b011;
    localparam [2:0] S4_TELEMETRY_HOLD   = 3'b100;

    assign telemetry_hold_gate       = ~telemetry_obs;
    assign hf_radio_fade_gate        = r_ge_1 & telemetry_obs;
    assign polar_radiation_gate      = s_ge_1 & telemetry_obs;
    assign gic_grid_watch_gate       = (g_ge_2 | bz_south) & telemetry_obs;
    assign spacecraft_safeguard_gate = (severe_flag | (r_ge_1 & s_ge_1 & bz_south)) & telemetry_obs;

    reg [2:0] next_state_d;

    always @(*) begin
        if (telemetry_hold_gate)
            next_state_d = S4_TELEMETRY_HOLD;
        else if (spacecraft_safeguard_gate)
            next_state_d = S3_SEVERE_SAFEGUARD;
        else if (gic_grid_watch_gate)
            next_state_d = S2_STORM_ACTIVE;
        else if (hf_radio_fade_gate | polar_radiation_gate)
            next_state_d = S1_SOLAR_ELEVATED;
        else
            next_state_d = S0_NOMINAL_WATCH;
    end

    always @(posedge clk or negedge rst_n) begin
        if (!rst_n)
            state_q <= S0_NOMINAL_WATCH;
        else
            state_q <= next_state_d;
    end
endmodule
