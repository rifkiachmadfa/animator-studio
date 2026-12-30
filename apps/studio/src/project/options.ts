/** Click-to-pick answers for the project form. Keys are section names or card field names. */
export interface Choice { options: string[]; single?: boolean }

const many = (list: string): Choice => ({ options: list.split('|') });
const one = (list: string): Choice => ({ options: list.split('|'), single: true });

export const CHOICES: Record<string, Choice> = {
  genre: many('Horor|Horor psikologis|Horor supernatural|Urban legend|Misteri|Thriller|Detektif|Komedi|Komedi keluarga|Drama|Drama keluarga|Romansa|Slice of life|Petualangan|Fantasi|Fiksi ilmiah|Aksi|Edukasi|Sejarah|Dongeng dan cerita rakyat|Anak-anak|Religi|Motivasi|Kisah nyata'),
  mood: many('Sunyi|Mencekam|Pelan dan menekan|Rasa tidak aman|Penasaran|Tegang|Misterius|Hangat|Lucu|Konyol|Ceria|Haru|Sedih|Nostalgia|Romantis|Tenang|Santai|Penuh semangat|Ajaib|Gelap|Melankolis|Mengejutkan di akhir'),
  story: one('Orang biasa mengalami kejadian aneh yang tidak bisa dijelaskan|Setiap episode satu rahasia kecil terbongkar|Keseharian sebuah keluarga dengan masalah yang berbeda tiap episode|Sekelompok teman memecahkan satu misteri|Seorang tokoh belajar satu hal baru tiap episode|Kisah cinta yang berkembang pelan-pelan|Petualangan ke satu tempat baru tiap episode|Cerita rakyat yang dituturkan ulang di masa kini'),
  audience: many('Anak-anak|Remaja|Dewasa muda|Dewasa|Semua umur|Keluarga|Bahasa Indonesia santai|Bahasa Indonesia baku|Campur bahasa gaul|Bahasa Inggris|Bahasa Sunda|Bahasa Jawa'),
  platform: many('TikTok|Instagram Reels|YouTube Shorts|YouTube|Video tegak|Video lebar|15–30 detik|30–45 detik|45–60 detik|1–3 menit|3–5 menit'),
  pov: one('Orang pertama (“aku”)|Orang kedua (“kamu”)|Orang ketiga mengikuti satu tokoh|Orang ketiga serba tahu|Tanpa narator, hanya dialog'),
  narrator: many('Anak-anak|Remaja|Dewasa muda|Dewasa|Lansia|Suara laki-laki|Suara perempuan|Pelan|Cepat|Tenang|Ceria|Berbisik|Serius|Santai|Makin tegang menjelang akhir'),
  dialogue: one('Dibacakan narator|Suara terpisah untuk tiap tokoh|Narator dan suara tokoh bergantian|Tanpa dialog'),
  structure: many('Pembuka yang langsung menarik|Kejadian biasa di awal|Masalah muncul|Eskalasi bertahap|Titik balik|Plot twist|Cliffhanger|Akhir dengan pertanyaan|Akhir bahagia|Akhir menggantung|Pesan moral di akhir'),
  pacing: many('Pelan|Sedang|Cepat|Kalimat pendek satu per satu|Jeda panjang sebelum kejutan|Diam sebelum klimaks|Makin cepat menjelang akhir|Jeda untuk punchline'),
  lineShading: many('Bentuk sederhana|Bayangan keras|Bayangan lembut|Tanpa bayangan|Tanpa garis tepi|Garis tepi tipis|Grain halus|Tekstur kertas'),
  lighting: many('Gradasi gelap, cahaya terbatas|Siang terang|Pagi hangat|Senja keemasan|Malam kebiruan|Cahaya layar HP|Lampu kecil|Lampu neon|Cahaya lilin|Mendung|Kontras tinggi|Merata dan lembut'),
  camera: many('Sudut pandang narator|Close-up wajah|Medium shot|Wide shot|Zoom pelan|Geser pelan|Kamera diam|Over the shoulder|Sudut rendah|Sudut tinggi|Detail benda'),
  animation: many('Gerak minim|Pelan|Sedang|Lincah|Ekspresif|Hindari gerak mendadak|Napas dan kedipan|Potongan langsung|Transisi fade|Sedikit guncangan saat tegang'),
  captionStyle: many('Pendek mengikuti narasi|Kata per kata|Kalimat penuh|Di bawah|Di tengah|Huruf besar|Kata penting diberi warna|Warna berbeda tiap pembicara|Garis luar gelap|Muncul seperti mengetik'),
  ambience: many('Detak jam|Dengung listrik|Kipas angin|Jangkrik|Hujan|Angin|Malam yang sepi|Lalu lintas|Keramaian pasar|Suasana sekolah|Burung pagi|Ombak|Hutan'),
  music: many('Tanpa musik|Drone pelan|Piano lembut|Akustik hangat|Ceria dan ringan|Lo-fi|Orkestra|Gamelan|Elektronik|Musik hilang saat momen penting'),
  soundEffects: many('Langkah kaki|Ketukan pintu|Derit pintu|Gagang pintu|Detak jantung|Napas|Bisikan|Notifikasi HP|Telepon berdering|Benda jatuh|Kaca pecah|Petir|Tawa|Whoosh transisi|Ding'),
  recurringProps: many('HP|Kunci pintu|Jam dinding|Cermin|Foto lama|Buku harian|Surat|Boneka|Lampu|Payung|Tas sekolah|Motor|Sepeda|Cangkir'),
  secrets: many('Wujud sosok tidak diperlihatkan|Wajah tokoh tertentu disembunyikan|Penyebab kejadian tidak dijelaskan|Identitas penelepon|Isi ruangan tertutup|Akhir cerita dibiarkan terbuka'),
  donts: many('Darah|Kekerasan|Kekerasan terhadap anak|Jumpscare memekakkan|Sosok hantu yang jelas|Senjata|Rokok dan alkohol|Kata kasar|Adegan dewasa|Unsur SARA|Politik|Merek dagang'),

  Peran: one('Pemeran utama|Narator|Sahabat|Keluarga|Antagonis|Sumber teror|Guru atau mentor|Pendukung|Figuran'),
  Umur: one('Anak (6–12)|Remaja (13–18)|Dewasa muda (19–30)|Dewasa (31–55)|Lansia (56+)'),
  'Tampil di layar': one('Ya|Sebagian: siluet, punggung, atau tangan|Tidak pernah'),
  'Wajah dan tubuh': many('Kurus|Sedang|Berisi|Tinggi|Pendek|Rambut pendek|Rambut panjang|Rambut keriting|Kuncir|Sanggul|Botak|Berhijab|Berpeci|Kacamata|Kumis|Kantung mata|Agak bungkuk|Kulit sawo matang|Kulit kuning langsat|Kulit pucat'),
  Pakaian: many('Kaus longgar|Kemeja|Jaket|Hoodie|Daster|Gamis|Batik|Seragam sekolah|Seragam kerja|Piyama|Celana panjang|Celana pendek|Rok|Sandal|Sepatu|Kusam dan kusut'),
  'Ekspresi dan pose': many('Tenang|Ceria|Ragu|Waspada|Takut|Sedih|Marah|Bingung|Lelah|Tatapan kosong|Berjalan|Berlari|Berhenti|Menoleh pelan|Duduk|Berdiri diam|Memegang HP'),
  Suara: many('Pelan|Lantang|Lembut|Serak|Cempreng|Berat|Berbisik|Cepat|Lambat|Ramah|Dingin'),

  'Gambaran ruangan': many('Rumah sederhana|Kamar tidur|Ruang tengah|Dapur|Lorong|Teras|Kamar mandi|Ruang kelas|Kantor|Warung|Kamar hotel|Jalan kampung|Jalan kota|Taman|Hutan|Sawah|Pantai|Sempit|Luas|Berantakan|Rapi|Bangunan tua'),
  'Waktu dan cahaya': many('Pagi|Siang|Sore|Senja|Malam|Tengah malam|Terang|Redup|Hampir gelap|Hujan|Berkabut'),
  'Sudut pandang': one('Dari depan|Dari samping|Dari belakang tokoh|Dari pintu masuk|Dari lorong|Dari atas|Sudut rendah'),
  'Benda penting': many('Pintu|Jendela|Kunci|Saklar|Jam dinding|Tempat tidur|Meja|Kursi|Lemari|Cermin|Lampu|TV|Tirai|Tangga|Foto di dinding'),
  'Bagian yang bergerak': many('Tidak ada|Daun pintu|Gagang pintu|Kunci|Tirai|Jarum jam|Lampu berkedip|Kipas|Hujan di jendela|Bayangan'),
};
