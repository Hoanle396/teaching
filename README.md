# Thầy Hoàn: gia sư Toán lớp 9 đến 12

- `/`: bốn việc chính.
  - **Giải đề:** gửi ảnh, PDF, chữ viết tay hoặc gõ; tách câu, nhận dạng bài; lời giải từng bước có lí do và cách làm nhanh; chấm bài làm theo từng dòng; chỉ dùng kiến thức đúng lớp (`lib/grades.ts`).
  - **Dạy:** kiểm tra đầu vào, lộ trình theo kỳ thi và điểm mục tiêu; giảng từng bước bằng lời trên bảng, cuối mỗi bước chỉ hỏi em hiểu chưa.
  - **Luyện đề:** tốt nghiệp THPT, vào lớp 10, HSA phần Toán; câu tương tự; sổ lỗi sai nhắc lại sau 1, 3, 7, 16 ngày.
  - **Theo dõi:** bản đồ mạnh yếu theo chủ đề; báo cáo tuần cho phụ huynh ở `/bao-cao`.
- `/thanh-tra`: xem các buổi học, dự giờ, nghe trực tiếp, dặn riêng thầy, tạm dừng, đọc nhận xét sau buổi.
- `/lab`: đo giọng nói và độ trễ, dành cho người làm.

Dữ liệu buổi học nằm trong thư mục `data/` trên máy này, dạng tệp JSON. Xóa thư mục đó là xóa hết.

## Chạy

Cần Node 20.9 trở lên, pnpm, Python 3.12 trở lên và Chrome.

```sh
pnpm install
pnpm voice:setup             # một lần, cài giọng miễn phí chạy trên máy
cp .env.example .env   # điền khóa của gia sư muốn dùng
pnpm dev                     # chạy cả trang web lẫn giọng nói, mở http://localhost:3000
```

`ANTHROPIC_API_KEY` có thể để trống nếu đã chạy `ant auth login`
(ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart).
Không cần khóa nào cho hai bài thử đầu với giọng "Trên máy này" hoặc giọng của Chrome.
FreeAI chuyển nội dung chat tới bên thứ ba, có bên dùng để huấn luyện: chỉ để người lớn thử, không dùng với học sinh.

## Chạy bằng Docker

Cần Docker có ít nhất 4 GB RAM, nên có từ 2 CPU.

```sh
cp .env.example .env         # điền FREEAI_API_KEY, ACCESS_CODE, INSPECTOR_CODE
docker compose up -d --build # lần đầu mất vài phút, rồi mở http://localhost:8088
docker compose logs -f voice # đợi dòng "Sẵn sàng" thì thầy mới nói được
```

- Học sinh nhập `ACCESS_CODE`. Người phụ trách nhập `INSPECTOR_CODE`, mã này cũng mở được `/thanh-tra` và cho ghi giọng của thầy.
- **Đặt sau nginx của bạn:** forward tên miền vào `http://127.0.0.1:8088`. Giọng nói dùng WebSocket ở `/voice`, nên cần có hai dòng `Upgrade`:

  ```nginx
  location / {
      proxy_pass http://127.0.0.1:8088;
      proxy_http_version 1.1;
      proxy_set_header Host $host;
      proxy_set_header X-Real-IP $remote_addr;
      proxy_set_header Upgrade $http_upgrade;
      proxy_set_header Connection "upgrade";
      proxy_buffering off;
      proxy_read_timeout 1h;
      client_max_body_size 32m;
  }
  ```

  Bắt buộc có HTTPS, nếu không trình duyệt chặn mic và không giữ được mã vào lớp. Đổi cổng bằng `HTTP_PORT`; nginx nằm ở máy hoặc container khác thì đặt `HTTP_BIND=0.0.0.0`.
- **Giọng nói chậm hay bị giật:** xem `docker compose logs voice | grep "Tốc độ"`. Từ 1,2 trở lên thì nói liền mạch; dưới 1 thì thầy phải nghỉ giữa các câu, và cần thêm CPU. Chỉ đặt `VOICE_PRECISION=int8` trên CPU có VNNI, CPU cũ sẽ đọc méo tiếng.
- Dữ liệu nằm trong volume `thay-hoan_lop-hoc` và `thay-hoan_giong-rieng`. `docker compose down` giữ nguyên, thêm `-v` là xóa hết.
- Mang dữ liệu đang có sang Docker: `docker compose cp data/. web:/app/data` rồi `docker compose exec -u root web chown -R node:node /app/data`.

## Mô hình giọng chạy trên máy

- Nói: [VieNeu-TTS v3 Turbo](https://huggingface.co/pnnbao-ump/VieNeu-TTS-v3-Turbo), Apache 2.0.
- Nghe: [Zipformer-30M-RNNT-6000h](https://huggingface.co/hynt/Zipformer-30M-RNNT-6000h) của hynt, CC BY-NC-ND 4.0.
  Chỉ dùng phi thương mại; phải thay mô hình này nếu thu tiền.
- Dò tiếng nói: Silero VAD, qua [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx).

## Đáp án được kiểm tra thế nào

AI giải nháp rồi khai các phép tính quyết định; `voice-server/mathtool.py` tính lại bằng SymPy, lệch thì AI phải giải lại một lần.
Cách này bắt được lỗi tính toán, không bắt được lỗi hiểu sai đề. Câu trong đề luyện và bài mẫu thì có đáp án tính sẵn.

## Bấm máy tính Casio

`lib/casio.ts` sinh chuỗi phím cho fx-580VN X theo hướng dẫn chính thức của Casio. AI chỉ chọn loại phép tính.
Chưa hỗ trợ dòng khác như fx-880BTG hay fx-570VN PLUS vì phím và menu khác nhau.

## Cách thử giọng (`/lab`)

1. **Máy đọc đề**: nghe từng câu rồi chấm máy đọc đúng hay sai.
2. **Em đọc đề**: đọc to đề, chấm máy nghe đúng ý hay sai. Mỗi miền cần ít nhất một người thử.
3. **Học với gia sư**: nói chuyện và ngắt lời; trang tự đo độ trễ. Nên có ít nhất 20 lượt cho mỗi lựa chọn.

Đạt khi đọc và nghe đúng từ 90%, và một nửa số lượt trả lời bắt đầu trong 1,5 giây.
Kết quả nằm trong trình duyệt của máy đang thử; bấm "Tải kết quả" để giữ lại.

## Kiểm tra

```sh
pnpm test && pnpm typecheck && pnpm build
```

Các API trong phòng thử trả về 404 ở bản production vì chưa có đăng nhập.
