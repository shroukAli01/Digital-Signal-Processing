clear; close all; clc;
filename = input('Enter the audio filename (e.g., 341507__dpsa__speech_signal_processing_male.wav): ', 's');
% to check if file exists to avoid errors
if ~isfile(filename)
    error('File not found. Please ensure the audio file is in the same folder.');
end
[audio, fs] = audioread(filename);
% Convert to mono if stereo
if size(audio,2) > 1
    audio = mean(audio,2);
end
t = (0:length(audio)-1)/fs;
% Ask for filter order (User Input Requirement)
filter_order = input('Enter filter order (e.g., 100): ');
if isempty(filter_order), filter_order = 100; end

%%### ADDED: Filter Type Selection (FIR or IIR)
fprintf('\n--- Filter Type ---\n');
fprintf('1. FIR\n2. IIR\n');
filter_type = input('Select filter type [1=FIR / 2=IIR]: ');

%%### ADDED: FIR Window or IIR subtype
if filter_type == 1
    fprintf('\n--- FIR Window Type ---\n');
    fprintf('1. Hamming\n2. Hanning\n3. Blackman\n');
    win_choice = input('Select window [1/2/3]: ');
    switch win_choice
        case 1, win_name = 'hamming';
        case 2, win_name = 'hanning';
        case 3, win_name = 'blackman';
        otherwise, win_name = 'hamming';
    end
else
    fprintf('\n--- IIR Filter Type ---\n');
    fprintf('1. Butterworth\n2. Chebyshev Type I\n3. Chebyshev Type II\n');
    iir_choice = input('Select IIR type [1/2/3]: ');
end

%%### ADDED: Output Sample Rate Input
out_fs = input(sprintf('Enter output sample rate (press Enter for %d Hz): ', fs));
if isempty(out_fs)
    out_fs = fs;
end
%%###

% Choice of Mode
fprintf('\n--- Equalizer Modes ---\n');
fprintf('1. Preset Mode (Speech Optimized)\n');
fprintf('2. Custom Mode (User-defined bands)\n');
mode_choice = input('Select Mode [1 or 2]: ');
% 2. DEFINE BANDS & GAINS
if mode_choice == 2
    num_cust = input('Enter number of bands (5-10): ');
    bands = zeros(num_cust, 2);
    bands(1,1) = 0;
    for i = 1:num_cust
        fprintf('Band %d starts at %.0f Hz.\n', i, bands(i,1));
        bands(i,2) = input(['Enter end frequency for Band ' num2str(i) ': ']);
        if i < num_cust
            bands(i+1,1) = bands(i,2);
        end
    end
else
% Preset Bands for Speech
    bands = [0 100; 100 300; 300 800; 800 2000; 2000 5000; 5000 10000; 10000 20000];
end
numBands = size(bands,1);
gains_dB = zeros(1, numBands);
fprintf('\n--- Enter Gains in dB (0 = No Change) ---\n');
for i = 1:numBands
    gains_dB(i) = input(sprintf('Gain for Band %d (%.0f - %.0f Hz): ', i, bands(i,1), bands(i,2)));
end
gains = 10.^(gains_dB/20);
% 3. FILTERING & ANALYSIS
output = zeros(size(audio));
nyquist = fs/2;
for i = 1:numBands
    f1 = bands(i,1);
    f2 = bands(i,2);
    Wn = [f1 f2] / nyquist;
    Wn(Wn <= 0) = 0.001;
    Wn(Wn >= 1) = 0.999;

    %%### ADDED: FIR or IIR filter design inside the loop
    if filter_type == 1
        % FIR using selected window
        win_func = feval(win_name, filter_order + 1);
        if f1 <= 0
            b = fir1(filter_order, Wn(2), 'low', win_func);
        elseif f2 >= nyquist - 100
            b = fir1(filter_order, Wn(1), 'high', win_func);
        else
            b = fir1(filter_order, Wn, 'bandpass', win_func);
        end
        a = 1;
        % FIR filtering
        filtered = filtfilt(b, a, audio);
        output = output + (filtered * gains(i));

    else
        %%### ADDED: IIR using SOS for numerical stability
        switch iir_choice
            case 1  % Butterworth
                if f1 <= 0
                    [z,p,k] = butter(filter_order, Wn(2), 'low');
                elseif f2 >= nyquist - 100
                    [z,p,k] = butter(filter_order, Wn(1), 'high');
                else
                    [z,p,k] = butter(filter_order, Wn, 'bandpass');
                end
            case 2  % Chebyshev Type I
                if f1 <= 0
                    [z,p,k] = cheby1(filter_order, 1, Wn(2), 'low');
                elseif f2 >= nyquist - 100
                    [z,p,k] = cheby1(filter_order, 1, Wn(1), 'high');
                else
                    [z,p,k] = cheby1(filter_order, 1, Wn, 'bandpass');
                end
            case 3  % Chebyshev Type II
                if f1 <= 0
                    [z,p,k] = cheby2(filter_order, 40, Wn(2), 'low');
                elseif f2 >= nyquist - 100
                    [z,p,k] = cheby2(filter_order, 40, Wn(1), 'high');
                else
                    [z,p,k] = cheby2(filter_order, 40, Wn, 'bandpass');
                end
        end
        % Convert to SOS for numerical stability
        sos_matrix = zp2sos(z, p, k);
        filtered = sosfilt(sos_matrix, audio);
        output = output + (filtered * gains(i));
        % Convert back to b,a only for analysis plots
        [b, a] = zp2tf(z, p, k);
        %%###
    end

    %%  Analysis Plots (Grouped per Band)
    figure('Name', ['Band ' num2str(i) ' Analysis'], 'NumberTitle', 'off');
    subplot(2,2,1); freqz(b, a); title(['Frequency Response: Band ', num2str(i)]);
    subplot(2,2,2); impz(b, a); title('Impulse Response');
    subplot(2,2,3); stepz(b, a); title('Step Response');
    subplot(2,2,4); zplane(b, a); title('Pole-Zero Plot');

    %%### ADDED: Separate Phase Response plot + Filter Info box
    figure('Name', ['Band ' num2str(i) ' Phase & Info'], 'NumberTitle', 'off');
    subplot(1,2,1);
    [H, W] = freqz(b, a, 1024, fs);
    plot(W, angle(H)*180/pi);
    xlabel('Frequency (Hz)'); ylabel('Phase (degrees)');
    title(['Phase Response - Band ' num2str(i)]); grid on;
    subplot(1,2,2); axis off;
    if filter_type == 1
        info_text = sprintf('Filter: FIR\nWindow: %s\nOrder: %d\nBand: %.0f-%.0f Hz\nGain: %.1f dB', ...
            win_name, filter_order, f1, f2, gains_dB(i));
    else
        iir_names = {'Butterworth','Chebyshev I','Chebyshev II'};
        info_text = sprintf('Filter: IIR\nType: %s\nOrder: %d\nBand: %.0f-%.0f Hz\nGain: %.1f dB', ...
            iir_names{iir_choice}, filter_order, f1, f2, gains_dB(i));
    end
    text(0.1, 0.5, info_text, 'Units','normalized','FontSize',11,...
        'VerticalAlignment','middle','FontName','Courier');
    title('Filter Info');
    %%###

end
% 4. NORMALIZATION & PERFORMANCE EVALUATION
%%### ADDED: NaN/Inf safety check
if any(isnan(output)) || any(isinf(output))
    warning('Output contains NaN or Inf values — replacing with zeros.');
    output(isnan(output) | isinf(output)) = 0;
end
if max(abs(output)) > 0
    output = output / max(abs(output));
end
%%###

% Time Domain Comparison
figure('Name', 'Time Domain Comparison');
subplot(2,1,1); plot(t, audio); title('Original Signal'); grid on;
subplot(2,1,2); plot(t, output); title('Filtered Signal'); grid on;

%%### ADDED: Frequency Domain Comparison (FFT)
figure('Name', 'Frequency Domain Comparison', 'NumberTitle', 'off');
N = length(audio);
f_axis = (0:N-1) * (fs/N);
half = 1:floor(N/2);
Y_orig = fft(audio);
Y_out  = fft(output);
subplot(2,1,1);
plot(f_axis(half), 20*log10(abs(Y_orig(half)) + eps), 'b');
xlabel('Frequency (Hz)'); ylabel('Magnitude (dB)');
title('Original Signal - Frequency Domain'); grid on;
subplot(2,1,2);
plot(f_axis(half), 20*log10(abs(Y_out(half)) + eps), 'r');
xlabel('Frequency (Hz)'); ylabel('Magnitude (dB)');
title('Processed Signal - Frequency Domain'); grid on;
%%###

% Frequency Domain Comparison (PSD)
figure('Name', 'Power Spectral Density Comparison');
subplot(2,1,1); pwelch(audio, [], [], [], fs); title('PSD - Original');
subplot(2,1,2); pwelch(output, [], [], [], fs); title('PSD - Filtered');
% Spectrogram Comparison
figure('Name', 'Spectrogram Comparison');
subplot(2,1,1); spectrogram(audio, 256, [], [], fs, 'yaxis'); title('Original Spectrogram');
subplot(2,1,2); spectrogram(output, 256, [], [], fs, 'yaxis'); title('Filtered Spectrogram');
% 5. SAMPLE RATE MODIFICATIONS & PLAYBACK
fprintf('\nPlaying Original Audio...\n');
sound(audio, fs);
pause(length(audio)/fs + 1);
fprintf('Playing Filtered Audio (Normal Speed)...\n');
sound(output, fs);

%%### ADDED: Dynamic filename based on filter type
if filter_type == 1
    filt_label = ['FIR_' win_name];
else
    iir_labels = {'Butter','Cheby1','Cheby2'};
    filt_label = ['IIR_' iir_labels{iir_choice}];
end
fname_normal = ['output_' filt_label '_normal.wav'];
fname_4x     = ['output_' filt_label '_4x.wav'];
fname_half   = ['output_' filt_label '_half.wav'];
%%###

audiowrite(fname_normal, output, out_fs);
pause(length(output)/fs + 1);
% Requirement: 4x Sample Rate
fprintf('Saving 4x Sample Rate version...\n');
audiowrite(fname_4x, output, out_fs * 4);
% Requirement: 0.5x Sample Rate
fprintf('Saving 0.5x Sample Rate version...\n');
audiowrite(fname_half, output, round(out_fs * 0.5));
fprintf('\nSuccess! All plots generated and wav files saved to folder.\n');