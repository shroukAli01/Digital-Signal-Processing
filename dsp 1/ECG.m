clear; clc; close all;

%%  DATA LOADING & PRE-PROCESSING
Fs = 360; 
gain = 200; 
base = 1024;
duration = 10; % seconds

fid = fopen('106.dat', 'rb');
if fid == -1
    error('100.dat not found! Ensure it is in the current folder.');
end

raw = fread(fid, [3, Inf], 'uint8');
fclose(fid);

% Safety trimming
N = min(size(raw,2), Fs*duration);
raw = raw(:,1:N);

% Decode 212 format
sig0_high = bitand(raw(2,:), 15); % Low nibble of byte 2
MLII = bitshift(sig0_high, 8) + raw(1,:);
MLII(MLII > 2047) = MLII(MLII > 2047) - 4096;

ecg_raw = (double(MLII) - base) / gain;
t = (0:length(ecg_raw)-1) / Fs;



%%  USER CONFIGURATION
disp('Choose filter types for ECG denoising:');

hp_type = lower(input('Select High-pass filter (fir / cheby): ','s'));
if ~ismember(hp_type, {'fir','cheby'})
    error('Invalid High-pass choice!');
end

notch_type = lower(input('Select Notch filter (butter / notch): ','s'));
if ~ismember(notch_type, {'butter','notch'})
    error('Invalid Notch choice!');
end

lp_type = lower(input('Select Low-pass filter (butter / cheby): ','s'));
if ~ismember(lp_type, {'butter','cheby'})
    error('Invalid Low-pass choice!');
end

%% 3. FILTER DESIGN

% --- High-pass filter (remove baseline wander < 0.5 Hz)
order_fir = 200;
fc_hp = 0.5;

switch hp_type
    case 'fir'
        b_hp = fir1(order_fir, fc_hp/(Fs/2), 'high', hamming(order_fir+1));
        a_hp = 1;
        hp_name = 'FIR Hamming HPF';
    case 'cheby'
        [b_hp, a_hp] = cheby1(4, 1, fc_hp/(Fs/2), 'high');
        hp_name = 'Chebyshev HPF';
end

% --- Notch filter (remove 50 Hz interference)
switch notch_type
    case 'butter'
        [b_notch, a_notch] = butter(2, [48 52]/(Fs/2), 'stop');
        notch_name = 'Butterworth Notch';
    case 'notch'
        wo = 50/(Fs/2); % Frequency to reject
        bw = wo/35;      % Bandwidth
        % calculation of IIR Notch coefficients
        rho = exp(-pi * bw);
        b_notch = [1, -2*cos(pi*wo), 1];
        a_notch = [1, -2*rho*cos(pi*wo), rho^2];
        % Normalize to ensure 0 dB gain at other frequencies
        gain_norm = polyval(a_notch, exp(1j*0)) / polyval(b_notch, exp(1j*0));
        b_notch = b_notch * gain_norm;
        notch_name = ' IIR Notch (50 Hz)';
end


% --- Low-pass filter (remove muscle noise > 40 Hz)
order_lp = 4;
Rp = 1;

switch lp_type
    case 'butter'
        [b_lp, a_lp] = butter(4, 40/(Fs/2), 'low');
        lp_name = 'Butterworth LPF';
    case 'cheby'
        [b_lp, a_lp] = cheby1(order_lp, Rp, 40/(Fs/2), 'low');
        lp_name = 'Chebyshev LPF';
end

%%  FILTER ANALYSIS

filter_coeffs = { {b_hp, a_hp, hp_name}, ...
                  {b_notch, a_notch, notch_name}, ...
                  {b_lp, a_lp, lp_name} };

for i = 1:3
    b = filter_coeffs{i}{1};
    a = filter_coeffs{i}{2};
    name = filter_coeffs{i}{3};
    
    figure('Name', ['Analysis: ' name]);

    % Magnitude & Phase
    subplot(2,2,1);
    [h_f, w_f] = freqz(b, a, 1024, Fs);
    plot(w_f, 20*log10(abs(h_f))); grid on;
    title([name ' - Magnitude']); xlabel('Hz'); ylabel('dB');

    subplot(2,2,2);
    plot(w_f, unwrap(angle(h_f))*180/pi); grid on;
    title('Phase'); ylabel('Degrees');

    % Impulse & Step
    subplot(2,2,3); impz(b, a); title('Impulse');
    subplot(2,2,4); stepz(b, a); title('Step');

    % Pole-zero
    figure('Name', ['Pole-Zero: ' name]);
    zplane(b, a);

    % Print coefficients
    fprintf('\n--- %s ---\n', name);
    fprintf('b = %s\n', mat2str(b, 4));
    fprintf('a = %s\n', mat2str(a, 4));
end

%%  IMPLEMENTATION

ecg_hp = filtfilt(b_hp, a_hp, ecg_raw);
ecg_notch = filtfilt(b_notch, a_notch, ecg_hp);
ecg_final = filtfilt(b_lp, a_lp, ecg_notch);

%%  FILTERING STAGES VISUALIZATION

figure('Name','Filtering Stages');
idx = 1:min(2*Fs, length(t));

plot(t(idx), ecg_raw(idx), 'k'); hold on;
plot(t(idx), ecg_hp(idx), 'b');
plot(t(idx), ecg_notch(idx), 'g');
plot(t(idx), ecg_final(idx), 'r');

legend('Raw','After HPF','After Notch','Final');
title('Filtering Stages');
xlabel('Time (s)'); ylabel('mV'); grid on;

%%  TIME DOMAIN COMPARISON

figure;
subplot(2,1,1);
plot(t, ecg_raw); title('Raw ECG'); grid on;

subplot(2,1,2);
plot(t, ecg_final, 'r'); title('Filtered ECG'); grid on;

%%  PSD ANALYSIS

figure;
[pxx_orig, f_p] = pwelch(ecg_raw, hanning(256), 128, 512, Fs);
[pxx_filt, ~] = pwelch(ecg_final, hanning(256), 128, 512, Fs);

plot(f_p, 10*log10(pxx_orig), 'b', ...
     f_p, 10*log10(pxx_filt), 'r','LineWidth',1.5);

legend('Raw','Filtered');
title('PSD Comparison'); xlabel('Hz'); ylabel('dB/Hz'); grid on;

%%  SPECTROGRAM

figure;
subplot(2,1,1);
spectrogram(ecg_raw, 128, 120, 128, Fs, 'yaxis');
title('Raw');

subplot(2,1,2);
spectrogram(ecg_final, 128, 120, 128, Fs, 'yaxis');
title('Filtered');

%%  SNR IMPROVEMENT

noise_est = ecg_raw - ecg_final;
snr_imp = 10 * log10(var(ecg_final) / (var(noise_est) + eps));

fprintf('\n--- Performance ---\n');
fprintf('SNR Improvement: %.2f dB\n', snr_imp);