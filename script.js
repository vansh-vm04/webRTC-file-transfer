    const socket = io();

    let pc;
    let channel;
    let role = "";
    let signalingReady = false;

    let receivedBuffers = [];
    let fileSize = 0;
    let receivedSize = 0;
    let fileName = "";
    let receivingFile = false;

    // Set up signaling once
    socket.on("signal", async (data) => {
      if (!pc) {
        log("⚠️ PC not ready");
        return;
      }

      try {
        if (data.offer && role === "receiver") {
          log("📨 Received offer");
          await pc.setRemoteDescription(data.offer);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit("signal", { answer });
          log("📤 Sent answer");
        }

        if (data.answer && role === "sender") {
          log("📨 Received answer");
          await pc.setRemoteDescription(data.answer);
        }

        if (data.candidate) {
          try {
            await pc.addIceCandidate(data.candidate);
          } catch (err) {
            log(`⚠️ ICE error: ${err.message}`);
          }
        }
      } catch (err) {
        log(`❌ Signaling error: ${err.message}`);
      }
    });

    function setRole(selectedRole) {
      log(`Setting role: ${selectedRole}`);
      role = selectedRole;

      pc = new RTCPeerConnection({
        iceServers: [
          { urls: "stun:stun.l.google.com:19302" },
          { urls: "stun:stun1.l.google.com:19302" },
          { urls: "stun:stun2.l.google.com:19302" },
          { urls: "stun:stun3.l.google.com:19302" },
          { urls: "stun:stun4.l.google.com:19302" }
        ]
      });

      if (role === "sender") {
        channel = pc.createDataChannel("file", { ordered: true });
        setupDataChannel();
      } else {
        pc.ondatachannel = (event) => {
          log("📥 Received data channel");
          channel = event.channel;
          setupDataChannel();
        };
      }

      pc.onconnectionstatechange = () => {
        log(`🔗 Connection state: ${pc.connectionState}`);
        if (pc.connectionState === "disconnected" || pc.connectionState === "failed") {
          sendState.isSending = false;
        }
      };

      pc.oniceconnectionstatechange = () => {
        log(`❄️ ICE connection state: ${pc.iceConnectionState}`);
        if (pc.iceConnectionState === "disconnected" || pc.iceConnectionState === "failed") {
          log("⚠️ ICE connection lost!");
          sendState.isSending = false;
        }
      };

      pc.onicegatheringstatechange = () => {
        log(`❄️ ICE gathering state: ${pc.iceGatheringState}`);
      };

      pc.onsignalingstatechange = () => {
        log(`📡 Signaling state: ${pc.signalingState}`);
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit("signal", { candidate: event.candidate });
        } else {
          log("✅ ICE gathering complete");
        }
      };

      start();
    }

    let sendState = {
      isSending: false,
      pausedDueToBuffer: false
    };

    function setupDataChannel() {
      if (!channel) {
        log("❌ Channel is null");
        return;
      }

      channel.binaryType = "arraybuffer";
      channel.bufferedAmountLowThreshold = 512 * 1024;
      // Don't set bufferedAmountLowThreshold here - it can cause issues
      
      // Log all readyState changes
      const logReadyState = () => {
        log(`   📊 Channel readyState: ${channel.readyState}, buffered: ${(channel.bufferedAmount / 1024).toFixed(0)}KB`);
      };

      channel.onopen = () => {
        log(`✅ Channel OPEN (${role})`);
        logReadyState();
        sendState.pausedDueToBuffer = false;
      };

      channel.onclose = () => {
        log("❌ Channel CLOSED");
        logReadyState();
        sendState.isSending = false;
      };

      channel.onerror = (event) => {
        let errorMsg = "unknown error";
        if (typeof RTCErrorEvent !== "undefined" && event instanceof RTCErrorEvent) {
          errorMsg = event.error?.message || event.error?.name || String(event.error);
        } else if (event.error) {
          errorMsg = event.error.message || String(event.error);
        } else {
          errorMsg = String(event);
        }
        log(`❌ Channel ERROR: ${errorMsg}`);
        logReadyState();
        log(`   🔗 PC state: ${pc.connectionState}, ICE: ${pc.iceConnectionState}`);
        sendState.isSending = false;
      };

      channel.onmessage = function(e) {
        // Only set this for receiver, but call it separately to avoid conflicts
        if (role === "receiver") {
          handleReceive(e);
        }
      };

      // Set bufferedamountlow handler AFTER everything else
      if (channel.readyState === "open") {
        sendState.pausedDueToBuffer = false;
      }

      log(`📌 Data channel setup complete (readyState: ${channel.readyState})`);
    }

    async function start() {
      try {
        if (role === "sender") {
          log("🎬 Creating offer...");
          const offer = await pc.createOffer({
            offerToReceiveData: true
          });
          await pc.setLocalDescription(offer);
          log("📤 Sent offer");
          socket.emit("signal", { offer });
        }
      } catch (err) {
        log(`❌ Start error: ${err.message}`);
      }
    }

    function testConnection() {
      if (!channel) {
        log("❌ Select a role first (Sender or Receiver)");
        return;
      }

      if (channel.readyState === "open") {
        log("✅ Channel is already OPEN!");
        try {
          channel.send("test");
          log("✅ Successfully sent test message");
        } catch (err) {
          log(`❌ Error sending test: ${err.message}`);
        }
        return;
      }

      if (channel.readyState === "connecting") {
        log("⏳ Channel is connecting... wait a moment");
        return;
      }

      if (channel.readyState === "closed") {
        log("❌ Channel is closed. Select role again.");
        return;
      }

      log(`ℹ️ Channel state: ${channel.readyState}`);
      log(`   PC: ${pc.connectionState}, ICE: ${pc.iceConnectionState}`);
    }

    function sendFile() {
      if (role !== "sender") {
        alert("Only sender can send file");
        return;
      }

      if (!channel) {
        log("❌ Data channel not created. Select Sender role again.");
        return;
      }

      log(`📊 Channel state check: readyState=${channel.readyState}, buffered=${(channel.bufferedAmount / 1024).toFixed(0)}KB`);
      log(`📊 PC state: ${pc.connectionState}, ICE: ${pc.iceConnectionState}`);

      if (channel.readyState !== "open") {
        log("⏳ Channel is not open yet. Wait for OPEN state and retry.");
        return;
      }

      const file = document.getElementById("fileInput").files[0];
      if (!file) {
        log("❌ No file selected");
        return;
      }

      if (sendState.isSending) {
        log("⚠️ Already sending a file");
        return;
      }

      sendState.isSending = true;
      const startTime = Date.now();

      const negotiatedMax = pc?.sctp?.maxMessageSize;
      const transportLimit = Number.isFinite(negotiatedMax) && negotiatedMax > 0 ? negotiatedMax : 64 * 1024;
      const maxChunkSize = Math.max(16 * 1024, Math.min(256 * 1024, transportLimit - 1024));
      const minChunkSize = 16 * 1024;
      let chunkSize = Math.max(minChunkSize, Math.min(64 * 1024, maxChunkSize));
      const maxBufferedBytes = 8 * 1024 * 1024;
      const lowBufferedBytes = 2 * 1024 * 1024;

      const metadata = {
        type: "meta",
        size: file.size,
        name: file.name,
        mime: file.type || "application/octet-stream",
        chunkSize
      };

      log(`📨 Sending: ${file.name} (${(file.size / 1024 / 1024).toFixed(2)} MB)`);
      log(`⚙️ Transfer config: chunk ${(chunkSize / 1024).toFixed(0)}-${(maxChunkSize / 1024).toFixed(0)}KB, sctpMax ${(transportLimit / 1024).toFixed(0)}KB`);

      const waitForBufferDrain = (targetBytes = lowBufferedBytes) => {
        return new Promise((resolve) => {
          if (!channel || channel.readyState !== "open" || channel.bufferedAmount <= targetBytes) {
            resolve();
            return;
          }

          let settled = false;
          const prevOnBufferedAmountLow = channel.onbufferedamountlow;

          const done = () => {
            if (settled) return;
            settled = true;
            channel.onbufferedamountlow = prevOnBufferedAmountLow;
            clearInterval(timer);
            clearTimeout(safetyTimeout);
            resolve();
          };

          channel.onbufferedamountlow = () => {
            if (typeof prevOnBufferedAmountLow === "function") {
              prevOnBufferedAmountLow();
            }
            if (!channel || channel.readyState !== "open" || channel.bufferedAmount <= targetBytes) {
              done();
            }
          };

          const timer = setInterval(() => {
            if (!channel || channel.readyState !== "open" || channel.bufferedAmount <= targetBytes) {
              done();
            }
          }, 10);

          const safetyTimeout = setTimeout(() => {
            done();
          }, 1000);
        });
      };

      const isQueueFullError = (err) => {
        const msg = String(err?.message || err || "").toLowerCase();
        return msg.includes("send queue is full") || msg.includes("operationerror");
      };

      const sendChunkSafely = async (buffer) => {
        while (true) {
          if (!channel || channel.readyState !== "open") {
            throw new Error("Channel closed during transfer");
          }

          try {
            channel.send(buffer);
            return;
          } catch (err) {
            if (!isQueueFullError(err)) {
              throw err;
            }

            chunkSize = Math.max(minChunkSize, Math.floor(chunkSize * 0.8));
            await waitForBufferDrain(lowBufferedBytes);
          }
        }
      };

      const run = async () => {
        try {
          channel.send(JSON.stringify(metadata));

          let offset = 0;
          let lastLogTime = Date.now();

          while (offset < file.size) {
            if (!channel || channel.readyState !== "open") {
              throw new Error("Channel closed during transfer");
            }

            while (offset < file.size && channel.bufferedAmount < maxBufferedBytes) {
              const endOffset = Math.min(offset + chunkSize, file.size);
              const slice = file.slice(offset, endOffset);
              const buffer = await slice.arrayBuffer();

              await sendChunkSafely(buffer);
              offset = endOffset;

              if (channel.bufferedAmount > maxBufferedBytes * 0.9) {
                chunkSize = Math.max(minChunkSize, Math.floor(chunkSize * 0.75));
              } else if (channel.bufferedAmount < lowBufferedBytes) {
                chunkSize = Math.min(maxChunkSize, Math.floor(chunkSize * 1.15));
              }
            }

            if (channel.bufferedAmount >= maxBufferedBytes) {
              await waitForBufferDrain(lowBufferedBytes);
            }

            const now = Date.now();
            if (now - lastLogTime > 1500) {
              const percent = Math.round((offset / file.size) * 100);
              const elapsedSec = Math.max(0.1, (now - startTime) / 1000);
              const speed = (offset / 1024 / 1024 / elapsedSec).toFixed(1);
              log(`📤 ${percent}% (${(offset / 1024 / 1024).toFixed(1)}MB @ ${speed}MB/s, buf ${(channel.bufferedAmount / 1024).toFixed(0)}KB, chunk ${(chunkSize / 1024).toFixed(0)}KB)`);
              lastLogTime = now;
            }
          }

          channel.send(JSON.stringify({ type: "eof" }));
          const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
          const speed = ((file.size / 1024 / 1024) / Number(elapsed)).toFixed(1);
          log(`✅ File sent 🎉 (${elapsed}s @ ${speed}MB/s)`);
        } catch (err) {
          log(`❌ Send error: ${err.message}`);
        } finally {
          sendState.isSending = false;
        }
      };

      run();
    }

    function handleReceive(e) {
      try {
        if (typeof e.data === "string") {
          try {
            const meta = JSON.parse(e.data);

            if (meta.type === "meta" && meta.size !== undefined && typeof meta.size === "number") {
              receivingFile = true;
              fileSize = meta.size;
              fileName = meta.name || "received_file";
              receivedBuffers = [];
              receivedSize = 0;
              handleReceive.startTime = Date.now();
              handleReceive.lastLogTime = 0;

              log(`📥 Receiving: ${fileName} (${(fileSize / 1024 / 1024).toFixed(2)} MB)`);
            } else if (meta.type === "eof") {
              if (!receivingFile || receivedSize !== fileSize) {
                log(`⚠️ EOF received but size mismatch (${receivedSize}/${fileSize})`);
                return;
              }

              const elapsed = ((Date.now() - handleReceive.startTime) / 1000).toFixed(1);
              const speed = ((fileSize / 1024 / 1024) / Number(elapsed)).toFixed(1);
              log(`💾 Assembling file... (${elapsed}s @ ${speed}MB/s)`);

              const blob = new Blob(receivedBuffers);
              const url = URL.createObjectURL(blob);

              const a = document.createElement("a");
              a.href = url;
              a.download = fileName;
              a.click();

              log(`✅ Download complete: ${fileName}`);

              setTimeout(() => {
                URL.revokeObjectURL(url);
              }, 500);

              receivingFile = false;
              receivedBuffers = [];
              fileSize = 0;
              receivedSize = 0;
              handleReceive.lastLogTime = 0;
              handleReceive.startTime = 0;
            } else {
              log(`📨 Received message: ${e.data}`);
            }
          } catch {
            log(`📨 Received text: ${e.data}`);
          }
        } else if (e.data instanceof ArrayBuffer) {
          if (!receivingFile) {
            log("⚠️ Received binary chunk without active file metadata");
            return;
          }

          receivedBuffers.push(e.data);
          receivedSize += e.data.byteLength;

          if (!handleReceive.lastLogTime) handleReceive.lastLogTime = Date.now();
          const now = Date.now();
          if (now - handleReceive.lastLogTime > 1500) {
            const percent = fileSize > 0 ? Math.round((receivedSize / fileSize) * 100) : 0;
            const elapsed = ((now - handleReceive.startTime) / 1000).toFixed(1);
            const speed = ((receivedSize / 1024 / 1024) / elapsed).toFixed(1);
            log(`⬇️ ${percent}% (${(receivedSize / 1024 / 1024).toFixed(1)}MB @ ${speed}MB/s)`);
            handleReceive.lastLogTime = now;
          }
        }
      } catch (err) {
        log(`❌ Receive error: ${err.message}`);
      }
    }

    function log(msg) {
      document.getElementById("status").innerText += "\n" + msg;
    }