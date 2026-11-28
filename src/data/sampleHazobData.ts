import type { HazobRecord } from '../types/hazob';

export const SAMPLE_RIG20_RECORDS: HazobRecord[] = [
  {
    id: 'rig20-001',
    date: '28/11/2026',
    time: '07:45',
    observerName: 'Rizky Pratama',
    jobTitle: 'Assistant Driller',
    observationType: 'Unsafe',
    company: 'Silver City Drilling',
    location: 'Rig Floor - Rotary Table',
    hazardDescription:
      'Kunci pas 36mm tertinggal di tepi meja putar (rotary table) tanpa lanyard pengaman saat kru bersiap melakukan make-up drill pipe, berpotensi jatuh ke cellar atau terlempar saat rotary berputar.',
    actionsTaken:
      'Menghentikan aktivitas make-up sejenak (Stop Work), mengamankan kunci pas ke tool box berikat lanyard, dan mengingatkan kru floorman tentang house-keeping rig floor sebelum rotary diaktifkan.',
    furtherActions:
      'Lakukan pengecekan tool tether wajib setiap awal shift pada daftar periksa Pre-Tour Rig Floor.',
    category: 'Dropped Object',
    status: 'Closed',
    sourceFile: 'Outlook_HazOb_Rig20_001.msg',
    importedAt: '2026-11-28T01:00:00.000Z',
  },
  {
    id: 'rig20-002',
    date: '28/11/2026',
    time: '09:20',
    observerName: 'Darmawan Kusuma',
    jobTitle: 'Mud Engineer',
    observationType: 'Unsafe',
    company: 'GEOLOG Indonesia',
    location: 'Shaker House & Mud Tank #3',
    hazardDescription:
      'Tumpahan lumpur pemboran (OBM) menutupi grating walkway di depan Shale Shaker #2 sehingga permukaan sangat licin saat operator mengambil sampel cutting.',
    actionsTaken:
      'Memasang safety cone di akses masuk Shaker House dan membersihkan tumpahan menggunakan absorbent pad serta mencuci grating bersama roustabout.',
    furtherActions:
      'Periksa seal tray bawah Shale Shaker #2 yang mulai aus agar tumpahan lumpur tidak berulang.',
    category: 'Trips/ Slips',
    status: 'In Progress',
    sourceFile: 'Outlook_HazOb_Rig20_002.msg',
    importedAt: '2026-11-28T02:25:00.000Z',
  },
  {
    id: 'rig20-003',
    date: '28/11/2026',
    time: '10:50',
    observerName: 'Surya Ramadhan',
    jobTitle: 'Crane Operator',
    observationType: 'Unsafe',
    company: 'Duta Wakate',
    location: 'Pipe Rack Area - East Yard',
    hazardDescription:
      'Seorang helper berdiri tepat di jalur ayunan beban (Line of Fire) saat pengangkatan bundle tubing 3-1/2 inch menggunakan mobile crane dari trailer ke pipe rack.',
    actionsTaken:
      'Langsung membunyikan klakson peringatan, menahan pergerakan boom crane, dan meminta rigger memandu helper keluar ke zona aman serta menggunakan tag line 4 meter.',
    furtherActions:
      'Adakan penyegaran ulang materi Line of Fire dan zona eksklusi lifting bagi seluruh personel baru sebelum shift siang.',
    category: 'Line of Fire',
    status: 'Closed',
    sourceFile: 'Outlook_HazOb_Rig20_003.eml',
    importedAt: '2026-11-28T03:55:00.000Z',
  },
  {
    id: 'rig20-004',
    date: '27/11/2026',
    time: '14:15',
    observerName: 'Fajar Nugroho',
    jobTitle: 'Cementing Supervisor',
    observationType: 'Unsafe',
    company: 'Baker Cementing',
    location: 'High Pressure Treating Iron Line',
    hazardDescription:
      'Whipcheck safety restraint pada sambungan high pressure hose jalur cementing unit tidak terpasang melewati kedua sisi hammer union sesuai standar tekanan 5000 psi.',
    actionsTaken:
      'Menunda pressure test sementara, memasang ulang whipcheck dan safety sling secara benar di kedua sisi union, lalu memverifikasi bersama Company Man.',
    furtherActions:
      'Tambahkan verifikasi foto pemasangan restraint pada checklist Pre-Job Cementing Pressure Test.',
    category: 'Pressure',
    status: 'Closed',
    sourceFile: 'Outlook_HazOb_Rig20_004.msg',
    importedAt: '2026-11-27T07:20:00.000Z',
  },
  {
    id: 'rig20-005',
    date: '27/11/2026',
    time: '16:05',
    observerName: 'Wahyu Hidayat',
    jobTitle: 'Rig Electrician',
    observationType: 'Unsafe',
    company: 'Silver City Drilling',
    location: 'Generator House #2',
    hazardDescription:
      'Kabel power portable lampu sorot di dekat pintu Generator House #2 terkelupas isolasi luarnya akibat terjepit pintu baja dan berada dekat genangan air hujan.',
    actionsTaken:
      'Memutus aliran listrik melalui breaker panel, memasang LOTO tag "Out of Service", dan menggulung kabel rusak untuk diamankan ke workshop elektrikal.',
    furtherActions:
      'Ganti kabel dengan tipe heavy-duty rubber armored dan pasang cable bridge pelindung di lintasan pintu generator.',
    category: 'Equipment Damage',
    status: 'Open',
    sourceFile: 'Outlook_HazOb_Rig20_005.eml',
    importedAt: '2026-11-27T09:10:00.000Z',
  },
  {
    id: 'rig20-006',
    date: '27/11/2026',
    time: '11:30',
    observerName: 'Andi Saputra',
    jobTitle: 'Directional Driller',
    observationType: 'Safe',
    company: 'Baker Hughes DD',
    location: 'MWD Calibration Container',
    hazardDescription:
      'Tim MWD melaksanakan Job Safety Analysis (JSA) secara menyeluruh sebelum handling lithium battery pack, menggunakan sarung tangan anti-statis, kacamata pelindung, dan menyiapkan APAR CO2 di dekat area kerja.',
    actionsTaken:
      'Memberikan apresiasi positif secara langsung kepada teknisi MWD atas kepatuhan penuh terhadap prosedur penanganan baterai berbahaya.',
    furtherActions: 'Pertahankan standar persiapan kerja ini pada setiap pergantian tool string.',
    category: 'Safe Observation',
    status: 'Closed',
    sourceFile: 'Outlook_HazOb_Rig20_006.msg',
    importedAt: '2026-11-27T04:40:00.000Z',
  },
  {
    id: 'rig20-007',
    date: '26/11/2026',
    time: '08:40',
    observerName: 'M. Irfan Hakim',
    jobTitle: 'HSE Officer',
    observationType: 'Unsafe',
    company: 'Balam Energy',
    location: 'Chemical Storage Bund Wall',
    hazardDescription:
      'Dua drum caustic soda diletakkan di luar secondary containment bund wall tanpa label MSDS yang terbaca jelas, berisiko mencemari saluran drainase jika terjadi kebocoran saat hujan.',
    actionsTaken:
      'Meminta tim logistik memindahkan kedua drum ke dalam area containment menggunakan forklift dan memasang label hazard baru.',
    furtherActions:
      'Perluas kapasitas palet spill containment di gudang kimia dan lakukan audit mingguan label B3.',
    category: 'Environmental',
    status: 'In Progress',
    sourceFile: 'Outlook_HazOb_Rig20_007.msg',
    importedAt: '2026-11-26T01:50:00.000Z',
  },
  {
    id: 'rig20-008',
    date: '26/11/2026',
    time: '13:15',
    observerName: 'Teguh Prasetyo',
    jobTitle: 'Floorman',
    observationType: 'Unsafe',
    company: 'Silver City Drilling',
    location: 'Catwalk & V-Door Ramp',
    hazardDescription:
      'Terdapat beberapa potongan sling bekas dan kayu ganjal berserakan di sisi kanan jalur tangga V-Door yang menghalangi jalur evakuasi darurat dari Rig Floor.',
    actionsTaken:
      'Bersama rekan roustabout segera merapikan potongan kayu ke area scrap dan membuang sling rusak ke bin karantina agar jalur evakuasi bersih 100%.',
    furtherActions: 'Sediakan rak khusus dunnage kayu di sisi selatan catwalk agar tidak diletakkan di jalur akses.',
    category: 'Housekeeping',
    status: 'Closed',
    sourceFile: 'Outlook_HazOb_Rig20_008.eml',
    importedAt: '2026-11-26T06:20:00.000Z',
  },
  {
    id: 'rig20-009',
    date: '26/11/2026',
    time: '19:45',
    observerName: 'Yusuf Maulana',
    jobTitle: 'Field Service Technician',
    observationType: 'Unsafe',
    company: 'NOV Oil Field Services',
    location: 'Top Drive Hydraulic Unit',
    hazardDescription:
      'Sensor tekanan hidrolik pada panel kontrol Top Drive menunjukkan fluktuasi tidak normal disertai bunyi decit pada relief valve saat pengujian torsi.',
    actionsTaken:
      'Melaporkan langsung ke Driller dan Rig Mechanic untuk menghentikan pengujian dan mengisolasi unit hidrolik untuk troubleshooting.',
    furtherActions:
      'Lakukan kalibrasi ulang pressure transducer dan penggantian cartridge relief valve oleh teknisi spesialis NOV.',
    category: 'Equipment Failure',
    status: 'Open',
    sourceFile: 'Outlook_HazOb_Rig20_009.msg',
    importedAt: '2026-11-26T12:50:00.000Z',
  },
  {
    id: 'rig20-010',
    date: '25/11/2026',
    time: '10:10',
    observerName: 'dr. Nadia Lestari',
    jobTitle: 'Rig Medic',
    observationType: 'Safe',
    company: 'Medika Plaza',
    location: 'Rig 20 Clinic & Muster Point',
    hazardDescription:
      'Seluruh kru malam yang bertugas di area terbuka secara proaktif melakukan pengecekan hidrasi dan beristirahat di shaded shelter selama 10 menit saat indeks panas melewati batas aman.',
    actionsTaken:
      'Memberikan apresiasi kepada supervisor shift dan mencatat kepatuhan manajemen heat stress dalam log harian klinik.',
    furtherActions: 'Pertahankan ketersediaan air elektrolit dingin di setiap stasiun kerja utama.',
    category: 'Personal Intervention',
    status: 'Closed',
    sourceFile: 'Outlook_HazOb_Rig20_010.eml',
    importedAt: '2026-11-25T03:15:00.000Z',
  },
  {
    id: 'rig20-011',
    date: '25/11/2026',
    time: '15:30',
    observerName: 'Eko Kurniawan',
    jobTitle: 'Rigger Lead',
    observationType: 'Unsafe',
    company: 'HRP Citic',
    location: 'BOP Storage Skid',
    hazardDescription:
      'Webbing sling kapasitas 5 ton yang disiapkan untuk mengangkat valve BOP memiliki serat tepi robek sepanjang 3 cm dan label SWL sudah pudar.',
    actionsTaken:
      'Mengintervensi kru sebelum pengangkatan dimulai, memotong sling rusak agar tidak dapat digunakan kembali, dan menggantinya dengan wire rope sling bersertifikat warna hijau.',
    furtherActions:
      'Lakukan inspeksi mendadak seluruh rigging gear di container HRP Citic dan pastikan color-coding kuartal aktif diterapkan.',
    category: 'Suspended Loads',
    status: 'Closed',
    sourceFile: 'Outlook_HazOb_Rig20_011.msg',
    importedAt: '2026-11-25T08:40:00.000Z',
  },
  {
    id: 'rig20-012',
    date: '24/11/2026',
    time: '21:15',
    observerName: 'Agus Setiawan',
    jobTitle: 'Security Coordinator',
    observationType: 'Unsafe',
    company: 'Gada Nusantara Security',
    location: 'Main Gate Rig 20 Access Road',
    hazardDescription:
      'Lampu penerangan tower di sisi timur gerbang utama padam sehingga visibilitas pemeriksaan kendaraan truk suplai pada shift malam sangat terbatas.',
    actionsTaken:
      'Menempatkan lampu sorot portable bertenaga baterai dan mewajibkan petugas mengenakan rompi reflektif high-visibility serta tongkat lalu lintas menyala.',
    furtherActions:
      'Jadwalkan perbaikan lampu LED tower oleh tim elektrikal pada pagi hari besok.',
    category: 'Equipment Failure',
    status: 'Open',
    sourceFile: 'Outlook_HazOb_Rig20_012.eml',
    importedAt: '2026-11-24T14:25:00.000Z',
  },
  {
    id: 'rig20-013',
    date: '21/11/2026',
    time: '08:30',
    observerName: 'Bambang Triyono',
    jobTitle: 'Toolpusher',
    observationType: 'Unsafe',
    company: 'Silver City Drilling',
    location: 'Substructure & BOP Control Panel',
    hazardDescription:
      'Selang hidrolik akumulator Koomey unit jalur annular preventer terlihat bergetar kuat dan klem pengikat bracket kendor saat tes fungsi BOP mingguan.',
    actionsTaken:
      'Menghentikan tes fungsi sementara, mengisolasi tekanan hidrolik, serta mengencangkan ulang seluruh klem bracket bersama mekanik rig.',
    furtherActions:
      'Lakukan inspeksi torsi seluruh klem jalur hidrolik BOP setiap jadwal weekly BOP drill.',
    category: 'Pressure',
    status: 'Closed',
    sourceFile: 'Outlook_HazOb_Rig20_013.msg',
    importedAt: '2026-11-21T01:40:00.000Z',
  },
  {
    id: 'rig20-014',
    date: '20/11/2026',
    time: '13:45',
    observerName: 'Rendra Wijaya',
    jobTitle: 'Senior HSE Advisor',
    observationType: 'Unsafe',
    company: 'Balam Energy',
    location: 'Derrick Crown Block Access',
    hazardDescription:
      'Self-retracting lifeline (SRL) di jalur tangga derrick belum melewati inspeksi visual bulanan dan carabiner pengait menunjukkan tanda korosi permukaan.',
    actionsTaken:
      'Menarik unit SRL dari layanan, memasang tag karantina merah, dan mengganti langsung dengan unit cadangan bersertifikat inspeksi terbaru.',
    furtherActions:
      'Perbarui register inspeksi fall arrest equipment di ruang HSE dan lakukan audit bulanan bersama Derrickman.',
    category: 'Personal Intervention',
    status: 'Closed',
    sourceFile: 'Outlook_HazOb_Rig20_014.eml',
    importedAt: '2026-11-20T06:50:00.000Z',
  },
  {
    id: 'rig20-015',
    date: '19/11/2026',
    time: '10:15',
    observerName: 'Deni Kurnia',
    jobTitle: 'Forklift Operator',
    observationType: 'Unsafe',
    company: 'Duta Wakate',
    location: 'Laydown Yard & Material Warehouse',
    hazardDescription:
      'Pallet chemical barite ditumpuk tiga tingkat melebihi batas ketinggian aman dan miring ke arah jalur pejalan kaki menuju gudang material.',
    actionsTaken:
      'Memasang barikade sementara dan menurunkan tumpukan pallet menjadi maksimal dua tingkat menggunakan forklift dengan panduan banksman.',
    furtherActions:
      'Pasang marka batas tinggi tumpukan (max 2 tier) pada dinding area laydown yard.',
    category: 'Dropped Object',
    status: 'Closed',
    sourceFile: 'Outlook_HazOb_Rig20_015.msg',
    importedAt: '2026-11-19T03:20:00.000Z',
  },
  {
    id: 'rig20-016',
    date: '18/11/2026',
    time: '16:20',
    observerName: 'Taufik Hidayat',
    jobTitle: 'Cementing Operator',
    observationType: 'Safe',
    company: 'Baker Cementing',
    location: 'Bulk Cement Silo Area',
    hazardDescription:
      'Kru cementing melakukan pre-job toolbox talk lengkap, memasang dust mask respirator, dan memeriksa katup pelepas tekanan silo sebelum transfer semen bulk.',
    actionsTaken:
      'Memberikan pujian langsung atas kepatuhan SOP dan mendokumentasikan praktik kerja aman untuk laporan mingguan.',
    furtherActions:
      'Pertahankan kepatuhan penggunaan respirator debu dan checklist tekanan silo.',
    category: 'Safe Observation',
    status: 'Closed',
    sourceFile: 'Outlook_HazOb_Rig20_016.eml',
    importedAt: '2026-11-18T09:30:00.000Z',
  },
];
