import type { NameCultureId } from '../../types/nameGenerator';

/** Eight names of one script: first names and full names, female and male. */
export interface DemoNameSample {
  female: string[];
  male: string[];
  fullFemale: string[];
  fullMale: string[];
}

/**
 * The Demo's fixed names per culture (ticket #494, AC10; #496 AC9), drawn once
 * from the backend's generator (`app/domain/name_generator.py`, Faker, seed 494)
 * so the Demo answers `GET .../name-generator` with no request. `names` is in
 * Latin letters where a culture has them (Arabic, Hebrew, Hindi...: their
 * script); `original` is the other script of a culture written both ways. The
 * romanized Japanese and Chinese full names put the family name first (#496
 * AC11). The Korean Latin names (#537) are the Hangul sample through the
 * backend's romanization: "심현지" is "Shim Hyeon-ji".
 */
export const DEMO_NAMES: Record<NameCultureId, { names: DemoNameSample; original?: DemoNameSample }> = {
  american: {
    names: {
      female: ["Lori", "Melissa", "Mallory", "Sonya", "Alicia", "Veronica", "Maria", "Denise"],
      male: ["Donald", "James", "Scott", "Curtis", "Joseph", "Joe", "Jamie", "Jacob"],
      fullFemale: ["Jacqueline Moore", "Lisa Proctor", "Taylor Rowe", "Mindy Potts", "Brittany Cook", "Janet Brock", "Kaitlyn Baker", "Kristen Lucas"],
      fullMale: ["Jeffrey Adams", "Jason Mcbride", "Johnny Newman", "Wayne Garcia", "Gregory Parks", "Brandon Edwards", "Michael Lee", "Steven Wells"],
    },
  },
  british: {
    names: {
      female: ["Aimee", "Hilary", "Beth", "Ellie", "Sharon", "Julie", "Laura", "Sian"],
      male: ["Shane", "Ashley", "Charlie", "Dominic", "Russell", "Oliver", "Dennis", "Joe"],
      fullFemale: ["Gail Simmons", "Brenda Murphy", "Nicole Green", "Sheila Jones", "Alice Nash", "Dorothy Carter", "Linda Russell", "Sara Harding"],
      fullMale: ["Martin Morley", "Karl Wright", "Duncan Jones", "Wayne Cox", "Damien Willis", "Gerald Barber", "Samuel Burton", "Cameron Hughes"],
    },
  },
  italian: {
    names: {
      female: ["Sandra", "Roberta", "Tiziana", "Serena", "Cristina", "Alessia", "Allegra", "Simonetta"],
      male: ["Sante", "Guglielmo", "Raffaello", "Guido", "Panfilo", "Piergiorgio", "Galasso", "Pier"],
      fullFemale: ["Livia Pezzali", "Victoria Ughi", "Marina Savorgnan", "Loredana Burcardo", "Marina Pacelli", "Melania Palazzo", "Filippa Cossiga", "Rossana Anguillara"],
      fullMale: ["Maurilio Valentino", "Elladio Correr", "Telemaco Monte", "Orazio Storladi", "Sabatino Iadanza", "Raimondo Lupo", "Graziano Brugnaro", "Piero Sonnino"],
    },
  },
  german: {
    names: {
      female: ["Luzie", "Lilli", "Marlies", "Saskia", "Maike", "Rosi", "Suzanne", "Carina"],
      male: ["Alberto", "Alessandro", "Tibor", "Marius", "Ilhan", "Fred", "Heinz-Josef", "Frederik"],
      fullFemale: ["Viviane Kreusel", "Henny Gute", "Hella Kruschwitz", "Margarete Kruschwitz", "Michelle Reinhardt", "Irina Mies", "Türkan Kusch", "Antoinette Mies"],
      fullMale: ["Torsten Koch", "Imre Köhler", "Erol Fliegner", "Wolfram Scholtz", "Rainer Austermühle", "Reimer Keudel", "Oswin Reising", "Wilhelm Etzold"],
    },
  },
  spanish: {
    names: {
      female: ["Maura", "María", "Noemí", "Silvia", "Mercedes", "Sabina", "Verónica", "Brígida"],
      male: ["Agapito", "Albert", "Vicente", "Modesto", "Jose", "Emigdio", "Isaías", "Emiliano"],
      fullFemale: ["Georgina Reig Folch", "Griselda Puente Puig", "Oriana Seco Segura", "Águeda Quintana Bou", "Jimena Pedro Toro", "Florencia Herranz Correa", "María Ángeles Alcolea Olivé", "Palmira Chaparro Coronado"],
      fullMale: ["Josep Méndez Piñeiro", "Manolo Trujillo Soto", "Rodolfo Jódar Ródenas", "Ernesto Leon Bonilla", "Hugo Toledo Uribe", "Mohamed Tenorio Cabo", "Silvestre Ojeda Boix", "Valerio Millán Bermudez"],
    },
  },
  french: {
    names: {
      female: ["Clémence", "Agnès", "Alexandrie", "Valentine", "Laure", "Renée", "Nathalie", "Olivie"],
      male: ["Eugène", "Lucas", "Louis", "Victor", "René", "Michel", "Luc", "Benjamin"],
      fullFemale: ["Suzanne Tessier", "Véronique Guichard", "Isabelle Brunet", "Agathe Becker", "Marine Mace", "Christine Brunet", "Zoé Le Roux", "Monique Maury"],
      fullMale: ["Patrick Georges", "Gilles Rousset", "Robert Grenier", "Tristan Navarro", "Guy Royer", "Benjamin Humbert", "Thibaut Leduc", "Paul Imbert"],
    },
  },
  dutch: {
    names: {
      female: ["Maaike", "Lola", "Mette", "Rosalie", "Madelief", "Renske", "Sophia", "Dewi"],
      male: ["Alex", "Ali", "Zakaria", "Tim", "Mustafa", "Leon", "Ibrahim", "Kay"],
      fullFemale: ["Fenna de Pauw", "Jente Mansvelt", "Jennifer de Strigter", "Maria de Vries", "Mirthe van der Laarse", "Juliette van Laarhoven", "Tessa den Teuling", "Bibi van Landen"],
      fullMale: ["Tristan Zijlemans", "Lex de Beer", "Giel Keltenie", "Xavi Becht", "Samuel van Werl-Arnsberg", "Rafael van der Leek", "Wessel Jansdr", "Dani van Wessex"],
    },
  },
  polish: {
    names: {
      female: ["Krystyna", "Rozalia", "Sylwia", "Gaja", "Marianna", "Ewa", "Bianka", "Apolonia"],
      male: ["Sebastian", "Przemysław", "Konrad", "Gabriel", "Oskar", "Arkadiusz", "Maurycy", "Cezary"],
      fullFemale: ["Dorota Brzeźniak", "Marika Łodyga", "Dorota Wojcik", "Ida Doroszkiewicz", "Aniela Golda", "Inga Koniec", "Kamila Żakiewicz", "Malwina Stefankiewicz"],
      fullMale: ["Cezary Lalak", "Igor Grosz", "Leon Balcewicz", "Rafał Sypień", "Andrzej Szumny", "Ernest Szabla", "Leonard Lewek", "Nataniel Koperek"],
    },
  },
  portuguese: {
    names: {
      female: ["Núria", "Naiara", "Salomé", "Patrícia", "Carolina", "Alice", "Alícia", "Petra"],
      male: ["Marco", "Gonçalo", "Lisandro", "João", "Kévim", "Emanuel", "Salvador", "Tomás"],
      fullFemale: ["Maria Mendes", "Lorena Magalhães", "Benedita Mendes", "Juliana Moreira", "Juliana Faria", "Carolina Reis", "Violeta Almeida", "Yara Leite"],
      fullMale: ["Tomé Nogueira", "David Cardoso", "Martim Jesus", "Vasco Lourenço", "Paulo Moreira", "Manuel Figueiredo", "Vasco Oliveira", "Sérgio Rodrigues"],
    },
  },
  russian: {
    names: {
      female: ["Fyokla", "Viktoriya", "Akulina", "Alevtina", "Olga", "Irina", "Nina", "Marfa"],
      male: ["Ostap", "Yevstigney", "Orest", "Nikon", "Tvorimir", "Ratmir", "Rodion", "Olimpiy"],
      fullFemale: ["Anna Rybakova", "Margarita Martynova", "Margarita Zhuravleva", "Viktoriya Silina", "Yuliya Mishina", "Agafya Nosova", "Lyubov Molchanova", "Sinklitikiya Blokhina"],
      fullMale: ["Vysheslav Stepanov", "Sigizmund Mironov", "Naum Kapustin", "Seliverst Voronov", "Kallistrat Grishin", "Fadey Ignatov", "Porfiriy Dmitriyev", "Karp Belyayev"],
    },
    original: {
      female: ["Наина", "Элеонора", "Ольга", "Полина", "Антонина", "Любовь", "Анна", "Лариса"],
      male: ["Богдан", "Евграф", "Аркадий", "Серафим", "Савватий", "Давыд", "Савва", "Мирон"],
      fullFemale: ["Светлана Кириллова", "Лидия Егорова", "Людмила Мамонтова", "Акулина Орехова", "Елизавета Голубева", "Александра Князева", "Маргарита Дорофеева", "София Дьячкова"],
      fullMale: ["Савва Котов", "Добромысл Кондратьев", "Болеслав Гришин", "Антонин Дроздов", "Азарий Симонов", "Вячеслав Зыков", "Владислав Корнилов", "Юлиан Бобров"],
    },
  },
  japanese: {
    names: {
      female: ["Rika", "Yoko", "Kumiko", "Akemi", "Miki", "Naoko", "Mai", "Maaya"],
      male: ["Tsubasa", "Ryosuke", "Yoichi", "Shohei", "Takuma", "Mituru", "Yuki", "Hideki"],
      fullFemale: ["Yamada Mikako", "Suzuki Maaya", "Sasaki Haruka", "Takahashi Chiyo", "Maeda Yoko", "Fujita Akemi", "Ota Yui", "Yamaguchi Kumiko"],
      fullMale: ["Kobayashi Yuta", "Sasaki Yoichi", "Watanabe Yasuhiro", "Hashimoto Hideki", "Yoshida Ryosuke", "Suzuki Jun", "Ogawa Manabu", "Ota Naoki"],
    },
    original: {
      female: ["幹", "加奈", "春香", "香織", "花子", "知実", "あすか", "さゆり"],
      male: ["直樹", "亮介", "太郎", "直人", "学", "太一", "淳", "康弘"],
      fullFemale: ["清水 明美", "松田 香織", "遠藤 あすか", "渡辺 春香", "吉田 幹", "三浦 さゆり", "木村 あすか", "前田 明美"],
      fullMale: ["長谷川 京助", "岡田 京助", "斎藤 聡太郎", "池田 太一", "松本 和也", "斉藤 康弘", "斉藤 裕樹", "山本 淳"],
    },
  },
  korean: {
    names: {
      female: ["Eun-jeong", "Jeong-sun", "Eun-ju", "Chun-ja", "Gyeong-ja", "Hyeon-ji", "Su-min", "Su-bin"],
      male: ["Seung-min", "Jun-ho", "Sang-cheol", "Yeong-jin", "Yeong-gil", "Seong-ho", "Min-jae", "U-jin"],
      fullFemale: ["Shim Hyeon-ji", "Oh Ji-yeong", "Kim Hyeon-jeong", "Lee Sun-ok", "Park Ji-won", "Choi Su-min", "Lee Eun-ji", "Lee Su-min"],
      fullMale: ["Park Ju-won", "Joo Jae-ho", "Lee Dong-hyeon", "Kim Jeong-su", "Jang Seong-su", "Bae Byeong-cheol", "Kim Yeong-su", "Lee Hyeon-u"],
    },
    original: {
      female: ["은정", "정순", "은주", "춘자", "경자", "현지", "수민", "수빈"],
      male: ["승민", "준호", "상철", "영진", "영길", "성호", "민재", "우진"],
      fullFemale: ["심현지", "오지영", "김현정", "이순옥", "박지원", "최수민", "이은지", "이수민"],
      fullMale: ["박주원", "주재호", "이동현", "김정수", "장성수", "배병철", "김영수", "이현우"],
    },
  },
  chinese: {
    names: {
      female: ["Yang", "Xiuying", "Yan", "Jie", "Chao", "Tao", "Lei", "Ping"],
      male: ["Lei", "Na", "Ping", "Juan", "Yang", "Yan", "Xia", "Qiang"],
      fullFemale: ["Qiu Qiang", "Sun Gang", "Tian Ming", "Kang Ming", "Yi Jie", "Meng Chao", "Gao Xia", "Wan Jie"],
      fullMale: ["Qian Min", "Tian Xiulan", "Lei Tao", "Zhu Xia", "Song Yang", "Li Li", "Shao Gang", "Tao Xiuying"],
    },
    original: {
      female: ["桂香", "丽华", "桂英", "桂珍", "玲", "春梅", "燕", "玉珍"],
      male: ["洋", "佳", "欢", "军", "刚", "楠", "健", "建华"],
      fullFemale: ["陈海燕", "冯敏", "巫霞", "洪秀英", "陈桂荣", "周桂芳", "车玉梅", "梁艳"],
      fullMale: ["廖强", "江明", "秦超", "唐斌", "蒋浩", "何杰", "樊想", "施雷"],
    },
  },
  irish: {
    names: {
      female: ["Dianne", "Alison", "Anastasia", "Treacy", "Julie", "Sara", "June", "Olivia"],
      male: ["Kilian", "Desmond", "Kiernan", "Keith", "Walter", "Philip", "Maurice", "Mel"],
      fullFemale: ["Pauline Mac Fhearadhaigh", "Sorcha Ó Fuartháin", "Ursula Ó Gabhacháin", "Ita Mac Ualtair", "Alexandra Ó Faoláin", "Debra Mac Uaid", "Yvette Ó Duibhfhinn", "Noelle Ó Maolruanaigh"],
      fullMale: ["Micheal Ó Coinnigh", "Robert Ó Héiligh", "Frank Ó Conaill", "Cathal Ó Hiarfhlatha", "Stanley Ó Maoiléide", "Niall Ó Maoiliadh", "Cillian Ó Dúnlaing", "Wesley Mac Déid"],
    },
  },
  swedish: {
    names: {
      female: ["Linnéa", "Margareta", "Liselott", "Sara", "Alice", "Vilhelmina", "Louise", "Elisabeth"],
      male: ["Felix", "Ingemar", "Rune", "David", "Ingmar", "Kim", "Johan", "Isak"],
      fullFemale: ["Ingrid Holmberg", "Gudrun Broman", "Linnéa Westman", "Svea Olsson", "Maria Söderström", "Britt Hansson", "Gunilla Persson", "Isabel Forsberg"],
      fullMale: ["Lars Lundqvist", "Joachim Fransson", "Jan Paulsson", "Julian Lundmark", "Viktor Bengtsson", "Hans Månsson", "Arthur Haglund", "Mikael Edlund"],
    },
  },
  norwegian: {
    names: {
      female: ["Sigrid", "Reidun", "Synnøve", "Silje", "Ellen", "Anita", "Anna", "Siri"],
      male: ["Odd", "Joakim", "Marius", "Kristoffer", "Leif", "Gunnar", "Stig", "Tom"],
      fullFemale: ["May Kristiansen", "Liv Johansen", "Britt Kristiansen", "Karoline Lie", "Karoline Fredriksen", "Ellen Paulsen", "Vilde Aas", "Åse Isaksen"],
      fullMale: ["Torbjørn Mikkelsen", "Erik Brekke", "Olav Henriksen", "Tor Jensen", "Sebastian Lie", "Nils Tveit", "Jan Svendsen", "Roger Solheim"],
    },
  },
  danish: {
    names: {
      female: ["Mille", "Maya", "Odette", "Sonja", "Minna", "Sine", "Tilde", "Cecilie"],
      male: ["Alexander", "Allan", "Victor", "Oscar", "Klaus", "Gunner", "Karsten", "Aage"],
      fullFemale: ["Janni Christoffersen", "Sussie Mikkelsen", "Jenny Nørgaard", "Nanna Nørgaard", "Paulina Mathiesen", "Karoline Bach", "Victoria Dahl", "Bettina Bach"],
      fullMale: ["Yan Carlsen", "Kristian Carlsen", "Freddy Mortensen", "Nils Nielsen", "Simon Østergaard", "Richard Mathiesen", "Åbjørn Johansen", "Claus Kjeldsen"],
    },
  },
  finnish: {
    names: {
      female: ["Marianne", "Marjut", "Marita", "Sisko", "Alexandra", "Tuulikki", "Marja", "Helena"],
      male: ["Jarmo", "Juhani", "Tapani", "Heikki", "Leo", "Kalevi", "Ensio", "Mikael"],
      fullFemale: ["Tuulikki Turpeinen", "Pauliina Pennanen", "Tiina Hietanen", "Irene Koskinen", "Raili Lehtinen", "Helena Mäkinen", "Marja Laine", "Helena Laaksonen"],
      fullMale: ["Sakari Leinonen", "Niklas Vesterinen", "Atte Kokkonen", "Olli Halonen", "Johannes Oksanen", "Heikki Tarvainen", "Kalevi Holmberg", "Veli Korhonen"],
    },
  },
  czech: {
    names: {
      female: ["Gabriela", "Alice", "Anastázie", "Vanda", "Leona", "Sabina", "Olga", "Petra"],
      male: ["Kamil", "Svatopluk", "Samuel", "Vojtěch", "Slavomír", "Dobroslav", "René", "Zikmund"],
      fullFemale: ["Nina Jarošová", "Hana Svobodová", "Alexandra Žáková", "Miroslava Valentová", "Zdislava Dvořáková", "Hana Pavlíková", "Milada Vávrová", "Nikola Soukupová"],
      fullMale: ["Šimon Novák", "Martin Vávra", "Vilém Konečný", "Matouš Čech", "Tadeáš Strnad", "Zdeněk Pavlík", "Zbyněk Čermák", "Přemysl Tichý"],
    },
  },
  hungarian: {
    names: {
      female: ["Tímea", "Zsófia", "Rozália", "Annamária", "Mária", "Györgyi", "Piroska", "Anna"],
      male: ["Sándor", "Attila", "Gergely", "János", "András", "Tamás", "Ferenc", "József"],
      fullFemale: ["Kerekes Tímea", "Balog Róza", "Barna Csilla", "Varga Katalin", "Antal Andrea", "Horváth Krisztina", "Fehér Gabriella", "Horváth Julianna"],
      fullMale: ["Váradi Péter", "Fehér Zsolt", "Kovács Dénes", "Kocsis Gábor", "Horváth István", "Tóth Károly", "Farkas Milán", "Kerekes József"],
    },
  },
  greek: {
    names: {
      female: ["Panoraia", "Daizi", "Rodanthi", "Chloi", "Patapia", "Frantzeska", "Venetia", "Agapi"],
      male: ["Agathonikos", "Tilemachos", "Nikos", "Zinovios", "Minoas", "Ilias", "Kyros", "Lavrentios"],
      fullFemale: ["Chrysoula Karolidou", "Kallirroi Xygkakou", "Pierrina Oikonomopoulou", "Sevastiani Taxidou", "Kydonia Porfyriadou", "Kali Goula", "Kyparissia Brouzou", "Lemonia Moraiti"],
      fullMale: ["Erotokritos Dimiskis", "Symeon Chatzivlasiou", "Ion Chouliaras", "Isaak Tsopanidis", "Paschalis Gratsias", "Veniamin Petsas", "Ierotheos Ferentinos", "Kosmas Romaiou"],
    },
    original: {
      female: ["Φιλοθέη", "Λεώνη", "Κωστούλα", "Τζένη", "Εριφύλη", "Σταυρούλα", "Μελπομένη", "Ρουμπίνη"],
      male: ["Τιμολέων", "Μαγδαληνός", "Θεμιστοκλής", "Ζαφείρης", "Αντώνιος", "Λογοθέτης", "Στέλλιος", "Νίκων"],
      fullFemale: ["Λητώ Σαλέμη", "Αριστέα Μπαλανίκα", "Φλώρα Γκιριτζιώνη", "Ζαφειρία Γιακαμόζη", "Ραλλία Καρανάνου", "Αμφιτρίτη Σιμητοπούλου", "Κόσμια Γιαννακουδάκη", "Βρυσηίς Ρόγγα"],
      fullMale: ["Κάρολος Παππάς", "Σεραφείμ Κουτσογιάννης", "Ζηνόβιος Κωστούλας", "Αγάπιος Σκορδάκης", "Επαμεινώνδας Βαλασίδης", "Αδάμ Λεμονής", "Ζαχαρίας Πετρογιάννης", "Μιχάλης Μελιτσόπουλος"],
    },
  },
  turkish: {
    names: {
      female: ["Şahdiye", "Fatigül", "Altınbike", "Arziye", "Süheyda", "Kutun", "Seblâ", "Kısmet"],
      male: ["Kocabaş", "Kılıçbay", "Ülküdeş", "Demiryürek", "Köker", "Koray", "Tulun", "Korkmazalp"],
      fullFemale: ["Zaliha Ertaş", "Sevim Çamurcuoğlu", "Rahiye Çorlu", "Sevla Akçay", "Nilcan Soylu", "Nura Yüksel", "Feden Mansız", "Algış Öcalan"],
      fullMale: ["Hidir Gül", "Sadat Akça", "Berki Manço", "Oliver Şama", "Yılma Kısakürek", "Suat Sezgin", "Okanay Güçlü", "Çıdal Eraslan"],
    },
  },
  arabic: {
    names: {
      female: ["يارا", "بنان", "أروى", "أزهار", "ليساء", "دارين", "كرمة", "شهد"],
      male: ["مؤمن", "صارم", "لمّاح", "كنان", "كنعان", "نمر", "مقداد", "مكرّم"],
      fullFemale: ["عالية الخلفاوي", "لوجين جزيني", "لينا جهينة", "جود العقيدات", "أحلام تغلب بن وائل", "نشوة الشهابي", "بنفسج غطفان", "ريف حرب"],
      fullMale: ["مُسعف عتيبة", "عبد الحفيظ ميرفاب", "مسرور بنو سعد بن ليث بن بكر", "عبد الرّؤوف الخزرج", "محجوب عسير", "مُناضل عرموني", "رباح بيروتي", "راتب بنو كنز"],
    },
  },
  indian: {
    names: {
      female: ["Falguni", "Adya", "Amara", "Wakeeta", "Mahika", "Urmi", "Manya", "Shravya"],
      male: ["Samesh", "Harish", "Samar", "Rushil", "Veer", "Victor", "Saksham", "Chakradev"],
      fullFemale: ["Veda Pillai", "Watika Prabhu", "Kavya Dube", "Advika Pall", "Ekiya Dua", "Yahvi Natarajan", "Sai Swaminathan", "Vrishti Lall"],
      fullMale: ["Theodore Mani", "Krish Chahal", "Shaurya Subramaniam", "Yatin Srinivasan", "Chandresh Pai", "Caleb Munshi", "Balveer Halder", "Azaan Talwar"],
    },
  },
  mexican: {
    names: {
      female: ["Rosario", "Perla", "Vanesa", "Salma", "Catalina", "Aida", "Aldonza", "Sara"],
      male: ["Octavio", "Hernán", "Mariano", "Julio César", "Luis", "Felipe", "Lucas", "Leonardo"],
      fullFemale: ["Silvia Otero Téllez", "María Cristina Rico Padrón", "Arcelia Rincón Nazario", "Mariana Nieto Guardado", "Cecilia Alejandro Montero", "Yuridia Tello Chávez", "Cecilia Samaniego Mercado", "Juana Villanueva Salas"],
      fullMale: ["Modesto Irizarry Uribe", "Mario Loera Jiménez", "Benjamín Perea Zúñiga", "Óliver Salcido Rosado", "Bruno Montaño Briseño", "Jacobo Berríos Espino", "Ángel Saldaña Rojo", "Aurelio de la Garza Rodríquez"],
    },
  },
  brazilian: {
    names: {
      female: ["Clarice", "Allana", "Amanda", "Pietra", "Kamilly", "Maya", "Maria Júlia", "Maria Sophia"],
      male: ["Guilherme", "Nicolas", "Miguel", "Vitor", "Raul", "Nathan", "Caleb", "Léo"],
      fullFemale: ["Raquel Freitas", "Isabella Cassiano", "Alice Vasconcelos", "Marcela Silveira", "Zoe Carvalho", "Daniela Monteiro", "Lívia Sousa", "Maria Helena Pastor"],
      fullMale: ["Samuel Melo", "João Sousa", "Yuri Sampaio", "Pedro Lucas da Paz", "João Felipe Borges", "Otto Pereira", "Rodrigo Monteiro", "Rhavi Brito"],
    },
  },
  austrian: {
    names: {
      female: ["Zoey", "Valentina", "Elisa", "Alice", "Amelie", "Nikita", "Klara", "Michelle"],
      male: ["Franz", "Jonas", "Julian", "Steven", "Robert", "Elias", "Joshua", "Jonathan"],
      fullFemale: ["Marie-Sophie Schreiber", "Sabrina Loidl", "Natalia Krug", "Bianca Luger", "Luise Meier", "Lydia Haumer", "Ella Reinprecht", "Alexandra Stecher"],
      fullMale: ["Jakob Schuler", "Louis Fink", "Cornelius Moosbrugger", "Ilias Schwendinger", "Johann Pucher", "Richard Meusburger", "Lean Spitzer", "Florentin Schön"],
    },
  },
  swiss_german: {
    names: {
      female: ["Carol", "Carola", "Fabiola", "Imelda", "Zeynep", "Nicola", "Tenzin", "Sofia"],
      male: ["Roland", "Paul", "Raimund", "Armend", "Besim", "Gianluca", "Lucien", "Maurizio"],
      fullFemale: ["Margret Kohler", "Géraldine Zingg", "Corina Lang", "Fernanda Stalder", "Irmgard Thommen", "Agatha Maurer", "Ilaria Kunz", "Rahel Maurer"],
      fullMale: ["Biagio Kaufmann", "Yusuf Keller", "Miguel Fankhauser", "Faruk Seiler", "Ensar Ammann", "Rouven Jost", "Loïc Roth", "Yvan Eichenberger"],
    },
  },
  liechtensteiner: {
    names: {
      female: ["Luisa", "Marie", "Luna", "Sarah", "Alessia", "Vanessa", "Lynn", "Filippa"],
      male: ["Jan", "Lean", "Robin", "Fabian", "Leandro", "Lukas", "Lio", "Leano"],
      fullFemale: ["Larissa Hasler", "Johanna Büchel", "Luana Wohlwend", "Sophia Ritter", "Melissa Wille", "Diana Gstöhl", "Jule Schädler", "Laura Frick"],
      fullMale: ["Malik Meier", "Leopold Frick", "Leon Schädler", "Luca Meier", "Tobias Biedermann", "Julian Nägele", "Constantin Gassner", "Milan Eberle"],
    },
  },
  luxembourgish: {
    names: {
      female: ["Marie", "Renée", "Aloyse", "Virginie", "Eugénie", "Fabienne", "Jeannette", "Patricia"],
      male: ["Emile", "Henry", "Hermann", "Jean-Paul", "Jean", "Jacques", "Guy", "Claude"],
      fullFemale: ["Marie Zenner", "Suzanne Werner", "Marie Entringer", "Catherine Fernandes", "Jeanne Neu", "Laurence Welter", "Maria Schintgen", "Josiane Simon"],
      fullMale: ["Jean Michel", "Jean Mathieu", "Théo Wagner", "Gilbert Kohl", "Armand Weis", "Marcel Klein", "Robert Wagener", "Claude Zenner"],
    },
  },
  belgian_french: {
    names: {
      female: ["Marianne", "Marjorie", "Marie", "Sandrine", "Aline", "Véronique", "Deborah", "Delphine"],
      male: ["Henri", "Romain", "Daniel", "Hicham", "Hubert", "Kevin", "Jean-Marc", "Hugo"],
      fullFemale: ["Jennifer François", "Françoise Collignon", "Maria Vincent", "Sylvie Noël", "Michelle Thomas", "Caroline Duval", "Gabrielle Peters", "Johanna Devos"],
      fullMale: ["Liam Louis", "Jean Dieu", "Jan Pauwels", "Jordan Lorent", "Vincent Cambier", "Geoffrey Martin", "Arnaud Dumoulin", "Michel De Coster"],
    },
  },
  swiss_french: {
    names: {
      female: ["Zoé", "Denise", "Ana", "Anna", "Sandra", "Jessica", "Mélanie", "Maria"],
      male: ["Olivier", "Hugo", "Noah", "Thomas", "Raymond", "Nolan", "Claude", "Michel"],
      fullFemale: ["Sandrine Humbert", "Germaine Candaux", "Alicia Gilliéron", "Suzanne Broquet", "Denise Nüsslin", "Liliane Jacot-Descombes", "Yvonne Niquille", "Patricia Courvoisier"],
      fullMale: ["Vincent Meyer", "Loïc Cousin", "Claude Masseron", "Roger Nusslé", "Roger Boillat", "Maurice Bochud", "Manuel Beurret", "Henri Besançon"],
    },
  },
  flemish: {
    names: {
      female: ["Margot", "Marie-Jeanne", "Maria", "Sandra", "Amira", "Viviane", "Erna", "Esther"],
      male: ["Jef", "Simon", "Emiel", "Jelle", "Leon", "Jozef", "Jeroen", "Jan"],
      fullFemale: ["Hilde De Block", "Margareta Willekens", "Stephanie Van Hecke", "Martine Verstraeten", "Charlotte Dobbelaere", "Ine Van Roy", "Kaat De Wit", "Lieve Roels"],
      fullMale: ["Jonathan De Wulf", "Johan Van Poucke", "Kevin Reynders", "Willy Claes", "Ismail Smet", "Bilal Devos", "Muhammed De Groote", "Thijs Lambrechts"],
    },
  },
  irish_english: {
    names: {
      female: ["Maura", "Lydia", "Nikki", "Sophie", "Megan", "Shelby", "Tonicha", "Carol"],
      male: ["Alex", "Andrew", "Nicholas", "Gabriel", "Mairtin", "Gareth", "Kevin", "Lee"],
      fullFemale: ["Tara Griffen", "Jacqueline McNally", "Michelle McNealy", "Patrice Sullivan", "Johanna O'Flaherty", "India Cruise", "Jolene McEvaddy", "Karla McGee"],
      fullMale: ["Eric Fenighty", "Troy Berney", "Jesse Sweeney", "Colm Fehilly", "Padraig Mahoney", "Karl Raftis", "Nathan Kerins", "Ruari Murtagh"],
    },
  },
  catalan: {
    names: {
      female: ["Valèria", "Chlóe", "Aina", "Noa", "Josefa", "María Teresa", "María Del Carmen", "María Dolores"],
      male: ["Èric", "Manuel", "Lucas", "Pol", "Max", "Arnau", "Juan", "Nil"],
      fullFemale: ["Martina Herranz Correa", "Abril Olivé Chaparro", "Chlóe Valenzuela Méndez", "María Trujillo Soto", "Jana Ródenas Maestre", "Josefa Bonilla Rivas", "Valèria Toledo Uribe", "Noa Cabo Ojeda"],
      fullMale: ["Arnau Millán Bermudez", "Èric Barrera Uría", "Miguel Bernal Domingo", "Miguel Palomar Ángel", "Josep Llobet Ortiz", "Albert Guerrero Barroso", "Aleix Peralta Llamas", "Pol Suarez Romero"],
    },
  },
  icelandic: {
    names: {
      female: ["Mára", "Marey", "Pálhanna", "Sveinbjörg", "Minney", "Steinrós", "Valbjörk", "Borgný"],
      male: ["Amos", "Anton", "Salómon", "Kjallakur", "Gídeon", "Jakob", "Gneisti", "Hreiðmar"],
      fullFemale: ["Hrafna Þórhallisdóttir", "Sóllilja Erlendsdóttir", "Hjörtfríður Hróaldsdóttir", "Mýr Hróðgeirsdóttir", "Rita Margeirsdóttir", "Ísbjörg Júlíusdóttir", "Þeba Hugisdóttir", "Ásrós Júnísdóttir"],
      fullMale: ["Híram Knörrsson", "Hjálmþór Friðbjörnsson", "Díómedes Reynarsson", "Tjörvi Alisson", "Urðar Henningsson", "Stormur Marisson", "Cýrus Dennisson", "Kristian Haukvaldsson"],
    },
  },
  estonian: {
    names: {
      female: ["Sirje", "Reet", "Tatjana", "Eve", "Aleksandra", "Svetlana", "Merike", "Kristi"],
      male: ["Mihhail", "Juri", "Mati", "Meelis", "Indrek", "Tarmo", "Urmas", "Raivo"],
      fullFemale: ["Marina Maasik", "Malle Fjodorov", "Marina Vain", "Ljudmila Matvejev", "Ljudmila Kelder", "Eve Žukov", "Riina Sikk", "Aino Sisask"],
      fullMale: ["Margus Saar", "Raivo Võsu", "Ants Jefimov", "Pavel Kudrjavtsev", "Vello Laks", "Sander Susi", "Pavel Mandel", "Vladimir Kirs"],
    },
  },
  latvian: {
    names: {
      female: ["Emma", "Alīda", "Alma", "Sanita", "Jūla", "Otīlija", "Margrieta", "Milda"],
      male: ["Tenis", "Rihards", "Brencis", "Hermanis", "Harijs", "Māris", "Niks", "Jūlijs"],
      fullFemale: ["Rudīte Zālīte", "Marta Briede", "Rudīte Saulīte", "Sapa Saulīte", "Ingrīda Kalēja", "Aina Rozīte", "Vera Eglīte", "Ērika Zvirbule"],
      fullMale: ["Fricis Saulītis", "Krists Zeltiņš", "Janis Lagzdiņš", "Oskars Vilks", "Elvis Līcis", "Andris Turiņš", "Krišs Zariņš", "Jāzeps Zariņš"],
    },
  },
  lithuanian: {
    names: {
      female: ["Ignė", "Ineta", "Viltė", "Gytė", "Viktorija", "Dovilė", "Sandra", "Ariana"],
      male: ["Ernestas", "Nojus", "Tautvydas", "Gabrielius", "Gytis", "Jokūbas", "Ramūnas", "Adomas"],
      fullFemale: ["Aušra Grinienė", "Aurelija Vsiliauskienė", "Monika Nagienė", "Viktorija Kazlauskaitė", "Vanesa Nausėdaitė", "Viktorija Nagienė", "Ieva Nagienė", "Vakarė Poškaitė"],
      fullMale: ["Domantas Kalvėnas", "Arminas Gronskis", "Faustas Gronskis", "Domas Vsiliauskas", "Edvinas Žukauskas", "Vaidas Gronskis", "Arūnas Gailius", "Joris Kalvelis"],
    },
  },
  slovak: {
    names: {
      female: ["Nikola", "Miloslava", "Rebeka", "Vilma", "Nora", "Vanesa", "Žaneta", "Cecília"],
      male: ["Albert", "Aleš", "Róbert", "Ľudovít", "Filip", "Ladislav", "Kamil", "Koloman"],
      fullFemale: ["Zdenka Holičeková", "Karina Kyseľová", "Otília Labudová", "Sabína Murinová", "Leopolda Mariánová", "Kamila Doležalová", "Leopolda Kropiláková", "Lívia Kubová"],
      fullMale: ["Emanuel Dusko", "Radovan Salajka", "Alan Simon", "Izidor Puškár", "Mikuláš Ďurča", "Branislav Macek", "Igor Roháčik", "Jozef Mikloš"],
    },
  },
  slovenian: {
    names: {
      female: ["Anka", "Zora", "Liljana", "Ljudmila", "Mojca", "Mateja", "Daniela", "Polonca"],
      male: ["Goran", "Dominik", "Tim", "Vincenc", "Miroslav", "Viljem", "Filip", "Rudi"],
      fullFemale: ["Ines Jovanović", "Ljubica Šinkovec", "Ksenija Hočevar", "Ljubica Debeljak", "Milka Tavčar", "Metka Zorko", "Erna Kovačič", "Valerija Mavrič"],
      fullMale: ["Darko Zorko", "Zdenko Dolinar", "Silvo Pogačnik", "Vlado Bukovec", "Domen Koželj", "Cvetko Blažič", "Zvonko Jelen", "Boris Petrovič"],
    },
  },
  croatian: {
    names: {
      female: ["Nada", "Milica", "Rozalija", "Zora", "Nataša", "Vesna", "Danica", "Andrea"],
      male: ["Ante", "Roko", "Matej", "Hrvoje", "Marijan", "Kristijan", "Lovre", "Šime"],
      fullFemale: ["Ema Matošević", "Kristina Tuškan", "Kristina Čukman", "Marina Nakić", "Lorena Matko", "Bara Nikolić", "Katarina Pavelić", "Katarina Jakopec"],
      fullMale: ["Dejan Stupalo", "Vlado Bajan", "Zlatko Liović", "Valter Prtenjača", "David Dujmović", "Matija Kučić", "Viktor Marić", "Nikola Pecotić"],
    },
  },
  romanian: {
    names: {
      female: ["Safta", "Renata", "Teea", "Sânziana", "Cecilia", "Aida", "Alexandrina", "Silvana"],
      male: ["Sandu", "Ianis", "Paul", "Ieremia", "Nelu", "Nicuță", "Ernest", "Niculiță"],
      fullFemale: ["Julia Tomescu", "Julia Stan", "Magdalena Pop", "Laura Cristea", "Maia Mocanu", "Marinela Mocanu", "Dumitra Dinu", "Sabina Aanei"],
      fullMale: ["Manole Stan", "Cristobal Dinu", "Simion Marin", "Mitruț Stănescu", "Severin Popa", "Haralambie Stancu", "Pavel Ionescu", "Horia Cristea"],
    },
  },
  bulgarian: {
    names: {
      female: ["Devi", "Altaya", "Anelina", "Spasiyana", "Kitchitsa", "Rozana", "Kloya", "Palomina"],
      male: ["Lenin", "Chudomir", "Hristalin", "Dzhanko", "Lev", "Lanselot", "Roska", "Laskal"],
      fullFemale: ["Holi Krushovska", "Sevdelina Plyunkova", "Venislava Krushovska", "Nastia Sopadzhieva", "Nedelyana Belezhkova", "Deniandra Kokoshkova", "Miliana Parvanova", "Gyugra Vasova"],
      fullMale: ["Nachiyan Rangelov", "Tonimir Dachev", "Penchin Tsotsov", "Nastradin Smardanski", "Frants Tuturilov", "Topolko Proykova", "Slaven Merakov", "Shipchan Patkov"],
    },
    original: {
      female: ["Деви", "Алтая", "Анелина", "Спасияна", "Китчица", "Розана", "Клоя", "Паломина"],
      male: ["Ленин", "Чудомир", "Христалин", "Джанко", "Лев", "Ланселот", "Роска", "Ласкал"],
      fullFemale: ["Холи Крушовска", "Севделина Плюнкова", "Венислава Крушовска", "Настия Сопаджиева", "Неделяна Бележкова", "Дениандра Кокошкова", "Милиана Първанова", "Гюгра Васова"],
      fullMale: ["Начиян Рангелов", "Тонимир Дачев", "Пенчин Цоцов", "Настрадин Смърдански", "Франц Тутурилов", "Тополко Пройкова", "Славен Мераков", "Шипчан Патков"],
    },
  },
  macedonian: {
    names: {
      female: ["Roza", "Nina", "Snezhana", "Cvetanka", "Cveta", "Vaska", "Ana", "Sanja"],
      male: ["Tome", "Kiril", "Simon", "Pavle", "Petre", "Gjorche", "Stojan", "Petar"],
      fullFemale: ["Biljana Koceva", "Jovana Krsteska", "Jovana Damjanovska", "Vaska Mladenovska", "Suzana Aleksovska", "Tanja Zafirovska", "Sofija Markovska", "Vasilka Gavrilovska"],
      fullMale: ["Trajche Zaev", "Nikola Mitrevski", "Trajan Krstev", "Jovan Petrovski", "Slobodan Dimovski", "Jovche Bojadjiev", "Risto Mihajlovski", "Tome Krsteski"],
    },
    original: {
      female: ["Роза", "Нина", "Снежана", "Цветанка", "Цвета", "Васка", "Ана", "Сања"],
      male: ["Томе", "Кирил", "Симон", "Павле", "Петре", "Ѓорче", "Стојан", "Петар"],
      fullFemale: ["Билјана Коцева", "Јована Крстеска", "Јована Дамјановска", "Васка Младеновска", "Сузана Алексовска", "Тања Зафировска", "Софија Марковска", "Василка Гавриловска"],
      fullMale: ["Трајче Заев", "Никола Митревски", "Трајан Крстев", "Јован Петровски", "Слободан Димовски", "Јовче Бојаџиев", "Ристо Михајловски", "Томе Крстески"],
    },
  },
  ukrainian: {
    names: {
      female: ["Danna", "Alla", "Albina", "Tetiana", "Liubov", "Olha", "Sofiia", "Oksana"],
      male: ["Tymofii", "Spas", "Venedykt", "Eduard", "Ihor", "Onysym", "Panteleimon", "Maksym"],
      fullFemale: ["Roksolana Shakhrai", "Odarka Vermenych", "Roksolana Svyrydenko", "Yustyna Syrotenko", "Klavdiia Dashkevych", "Alina Reva", "Volodymyra Dashenko", "Khrystyna Petliura"],
      fullMale: ["Prokhir Smyk", "Mykhailo Yaremkiv", "Les Korzh", "Prokhir Tsiupa", "Hordii Lahoda", "Arsen Filipenko", "Nestor Yurchyshyn", "Leontii Shchors"],
    },
    original: {
      female: ["Данна", "Алла", "Альбіна", "Тетяна", "Любов", "Ольга", "Софія", "Оксана"],
      male: ["Тимофій", "Спас", "Венедикт", "Едуард", "Ігор", "Онисим", "Пантелеймон", "Максим"],
      fullFemale: ["Роксолана Шахрай", "Одарка Верменич", "Роксолана Свириденко", "Юстина Сиротенко", "Клавдія Дашкевич", "Аліна Рева", "Володимира Дашенко", "Христина Петлюра"],
      fullMale: ["Прохір Смик", "Михайло Яремків", "Лесь Корж", "Прохір Цюпа", "Гордій Лагода", "Арсен Філіпенко", "Нестор Юрчишин", "Леонтій Щорс"],
    },
  },
  armenian: {
    names: {
      female: ["Yeva", "Alisa", "Alla", "Rima", "Liza", "Nvard", "Nazeli", "Nare"],
      male: ["Mkhitar", "Baghish", "Ashot", "Tadevos", "Mamikon", "Garegin", "Baghdasar", "Abraham"],
      fullFemale: ["Jeyn Krpeyan", "Ruzan Hakobyan", "Lala Ananyan", "Alina Kabaghyan", "Veronika Alaberkyan", "Yevgine Parsamyan", "Hripsime Hovsepyan", "Satenik Shahinyants"],
      fullMale: ["Adam Varpetyan", "Shmavon Movsisyan", "Aghasi Zelveyan", "Aleksandr Manukyan", "Poghos Chaloyan", "Jivan Chalikyan", "Aharon Tspnetsyan", "Khoren Azikyan"],
    },
    original: {
      female: ["Եվա", "Ալիսա", "Ալլա", "Ռիմա", "Լիզա", "Նվարդ", "Նազելի", "Նարե"],
      male: ["Մխիթար", "Բաղիշ", "Աշոտ", "Թադևոս", "Մամիկոն", "Գարեգին", "Բաղդասար", "Աբրահամ"],
      fullFemale: ["Ջեյն Կրպեյան", "Ռուզան Հակոբյան", "Լալա Անանյան", "Ալինա Կաբաղյան", "Վերոնիկա Ալաբերկյան", "Եվգինե Պարսամյան", "Հռիփսիմե Հովսեփյան", "Սաթենիկ Շահինյանց"],
      fullMale: ["Ադամ Վարպետյան", "Շմավոն Մովսիսյան", "Աղասի Զելվեյան", "Ալեքսանդր Մանուկյան", "Պողոս Չալոյան", "Ջիվան Չալիկյան", "Ահարոն Ծպնեցյան", "Խորեն Ազիկյան"],
    },
  },
  georgian: {
    names: {
      female: ["Tsiuri", "Zina", "Ani", "Anna", "Olia", "Lia", "Nargiza", "Nadejda"],
      male: ["Zurab", "Jemal", "Ucha", "Gogi", "Zakaria", "Nugzar", "Rati", "Konstantine"],
      fullFemale: ["Nino Machavariani", "Nazibrola Berulava", "Nino Khutsishvili", "Medea Merebashvili", "Mediko Diasamidze", "Zoia Sajaia", "Ana Shukakidze", "Marina Ghambashidze"],
      fullMale: ["Konstantine Gachechiladze", "Gia Mikava", "Vasil Qavelashvili", "Zaza Zhorzholiani", "Ushangi Meparishvili", "Ilia Sheqiladze", "Demur Qipshidze", "Levan Kantaria"],
    },
    original: {
      female: ["ციური", "ზინა", "ანი", "ანნა", "ოლია", "ლია", "ნარგიზა", "ნადეჯდა"],
      male: ["ზურაბ", "ჯემალ", "უჩა", "გოგი", "ზაქარია", "ნუგზარ", "რატი", "კონსტანტინე"],
      fullFemale: ["ნინო მაჭავარიანი", "ნაზიბროლა ბერულავა", "ნინო ხუციშვილი", "მედეა მერებაშვილი", "მედიკო დიასამიძე", "ზოია საჯაია", "ანა შუკაკიძე", "მარინა ღამბაშიძე"],
      fullMale: ["კონსტანტინე გაჩეჩილაძე", "გია მიქავა", "ვასილ ყაველაშვილი", "ზაზა ჟორჟოლიანი", "უშანგი მეფარიშვილი", "ილია შეყილაძე", "დემურ ყიფშიძე", "ლევან ქანთარია"],
    },
  },
  azerbaijani: {
    names: {
      female: ["Gülşən", "Arzu", "Ayçiçək", "Türkan", "Nazimə", "Şeyda", "Nazlı", "Səadət"],
      male: ["Nüsrət", "Fəxrəddin", "Nuşirəvan", "Nurşən", "Xudu", "Sirac", "Rafiq", "Ramil"],
      fullFemale: ["Səhər Hüseynova", "Tamaşa İdrisli", "Ülkər Axundlu", "Mənsurə İmanzadə", "Almaz Sultanlı", "Zərnigar Talıblı", "Gültəkin Seyidzadə", "Raziyə Salamoğlu"],
      fullMale: ["Turan Turallı", "Rəsul Qafarov", "Şakir Hacıbəyli", "Xəyyam Şeyxzadə", "İsmət Səmədoğlu", "Çingiz Yusifzadə", "Vaqif Bünyadzadə", "Sadıq Kərimzadə"],
    },
  },
  uzbek: {
    names: {
      female: ["Saida", "Laylo", "Dildora", "Bonu", "Osiyo", "Safiya", "Yasmina", "Zarina"],
      male: ["Shahzod", "Sardor", "Shohjahon", "Abror", "Asilbek", "Asad", "Alinur", "Muhammadsodiq"],
      fullFemale: ["Roziya Shahnozova", "Shahnoza Muxlisayeva", "Safina Shahnozova", "Diyora Aliyeva", "Diyora Elifova", "Osiyo Nilufarova", "Amina Sumayyeva", "Mumtoz Muzayyanova"],
      fullMale: ["Muslim Ulug‘bekov", "Aziz Firdavsev", "Muhammadsafo Akobirov", "Laziz Humoyunov", "Zakariyo Saidov", "Daler Mahdiev", "Akbar Lazizov", "Xolid Muhammadazizov"],
    },
  },
  algerian_arabic: {
    names: {
      female: ["روز", "أمل", "أمينة", "نجمة", "صفية", "مزرية", "ماريا", "ملاك"],
      male: ["غِلاس", "مالك", "لطفي", "وناس", "منير", "لمين", "إلياس", "علاء الدين"],
      fullFemale: ["نريمان زيتوني", "سومية بن يوسف", "أماني يحبَوي", "ليديا ميهوبي", "هدى بن عيسى", "روز طحراوي", "كاتيا نايلي", "ليندة لونيس"],
      fullMale: ["ناصر صالح", "رمزي ناصر", "ياسين محمودي", "محمد دربال", "رياض بن أحمد", "ماسِينيسا مالكي", "موسى طايبي", "موسى بن سعيد"],
    },
  },
  algerian_french: {
    names: {
      female: ["Yasmine", "Souad", "Yasmina", "Fouzia", "Amina", "Amira", "Yousra", "Rym"],
      male: ["Lamine", "Rabah", "Nassim", "Omar", "Ghilas", "Sofiane", "Riad", "Nazim"],
      fullFemale: ["Chanez Nasri", "Mina Rahmouni", "Mina Diaf", "Fouzia Abdellaoui", "Maya Soltani", "Fella Bouafia", "Sabrina Kebir", "Mira Rais"],
      fullMale: ["Rochdi Gasmi", "Taha Mokrane", "Lotfi Gherbi", "Amir Mesbah", "Youba Rahmani", "Salah Rabia", "Anis Khelil", "Amir Houari"],
    },
  },
  palestinian: {
    names: {
      female: ["يارا", "بنان", "أروى", "أزهار", "ليساء", "دارين", "كرمة", "شهد"],
      male: ["مؤمن", "صارم", "لمّاح", "كنان", "كنعان", "نمر", "مقداد", "مكرّم"],
      fullFemale: ["عالية أستيتية", "لوجين بدر", "لينا بدر", "جود التركمان", "أحلام النعنيش", "نشوة البرغوثي", "بنفسج دلاشة", "ريف ترابين"],
      fullMale: ["مُسعف دغمش", "عبد الحفيظ فطاير", "مسرور الزيدانية", "عبد الرّؤوف أستيتية", "محجوب مرمش", "مَجدي دلاشة", "ميمون الأدغم", "فاروق أستيتية"],
    },
  },
  saudi: {
    names: {
      female: ["يارا", "بنان", "أروى", "أزهار", "ليساء", "دارين", "كرمة", "شهد"],
      male: ["مؤمن", "صارم", "لمّاح", "كنان", "كنعان", "نمر", "مقداد", "مكرّم"],
      fullFemale: ["عالية آل حسين", "لوجين الحجار", "لينا الحجار", "جود آل سلطان", "أحلام الجفالي", "نشوة آل سعود", "بنفسج العليان", "ريف الحكير"],
      fullMale: ["مُسعف العقيل", "عبد الحفيظ المهيدب", "مسرور آل مقطة", "عبد الرّؤوف آل حسين", "محجوب حجار", "مَجدي العليان", "ميمون آل خضير", "فاروق مهنا"],
    },
  },
  persian: {
    names: {
      female: ["مهديس", "حسنا", "آيدا", "محيا", "یلدا", "زهرا", "عسل", "هانيه"],
      male: ["آرمين", "احسان", "پرهام", "اميرعلي", "محمد", "آرش", "سجاد", "ياسين"],
      fullFemale: ["ثنا ترکاشوند", "زينب رسولی", "آیناز ترکاشوند", "الناز صنایعی", "الناز سماوات", "یلدا هوشیار", "نيايش محمد پور", "معصومه فرجی"],
      fullMale: ["محمدمهدي هنری", "آریا جهانی", "پارسا همدانی", "محمدجواد محجوب", "حسين تهرانی", "محمدجواد شاکری", "عباس میردامادی", "آرش قاضی"],
    },
  },
  israeli: {
    names: {
      female: ["נאוה", "נטע", "נגה", "שחר", "אביגיל", "תמר", "נויה", "גפן"],
      male: ["בן", "הראל", "עידו", "אליה", "זוהר", "זיו", "ינאי", "יהונתן"],
      fullFemale: ["טליה יצחק", "חיה חדד", "אלישבע מזרחי", "תולין שורץ", "פיגא סגל", "שרה ביטון", "הילי חזן", "רומי כהן"],
      fullMale: ["אריאל לוי", "מוחמד יוסף", "אשר טויטו", "נתן כהן", "מוחמד שמעון", "אושר זוהר", "מחמוד אילוז", "גיא מרציאנו"],
    },
  },
  hindi: {
    names: {
      female: ["उषा", "गोपीनाथ", "आकाङ्क्षा", "अमिता", "सावित्री", "लीला", "रेशमी", "प्रिया"],
      male: ["नारायण", "यश", "गुलज़ार", "नंद", "मञ्जुनाथ", "शशि", "सुन्दर", "राजेश"],
      fullFemale: ["संजना राय", "रचना चोपरा", "संजना चोधरी", "सीता चोधरी", "कुमारी तिवारी", "ऐश्वर्या चवन", "निशा गावडे", "सीता खत्री"],
      fullMale: ["देवराज मेनन", "कुमार ताम्बे", "मनीश द्विवेदी", "विवेक नायर", "प्रकाश पवार", "ज़स्विन्देर् ताम्बे", "रामकृष्ण श्रीवास्तव", "शर्म थापा"],
    },
  },
  marathi: {
    names: {
      female: ["कल्पना", "अनिता", "वैशाली", "नेहा", "रीमा", "मेघा", "रेणुका", "गौरी"],
      male: ["प्रशांत", "प्रवीण", "सुनील", "रोहित", "मंगेश", "अनिरुद्ध", "पंकज", "मिलिंद"],
      fullFemale: ["मानसी गवळी", "कल्पना फडके", "अंजली राऊत", "माधुरी मोरे", "स्वाती कांबळे", "कल्पना देशमुख", "प्रिया मोरे", "मीनल पवार"],
      fullMale: ["मिलिंद देशमुख", "चेतन मोरे", "विकास माने", "सुनील साळुंखे", "मकरंद चव्हाण", "जितेंद्र ओक", "प्रशांत फडके", "माधव देशमुख"],
    },
  },
  gujarati: {
    names: {
      female: ["વર્ષા", "ઉર્વી", "કિરણ", "અંકિતા", "શ્વેતા", "પ્રાચી", "રાધીકા", "રચના"],
      male: ["પાર્થ", "હીરા", "નિતિન", "વિપુલ", "સમીર", "પ્રવીણ", "પંકજ", "બ્રિજેશ"],
      fullFemale: ["શ્રેયા જોષી", "શ્વેતા જોષી", "પૂજા ગઢવી", "ઉર્વી ચૌધરી", "પૂજા શર્મા", "કિરણ ગઢવી", "રચના પટેલ", "શ્વેતા જૈન"],
      fullMale: ["સંદિપ પટેલ", "કુમાર જૈન", "બ્રિજેશ કુમાર", "સુભાષ પટેલ", "રાકેશ પટેલ", "ચેતન જોષી", "યશ ચૌધરી", "મનોજ ચૌધરી"],
    },
  },
  odia: {
    names: {
      female: ["ସୁଜାତା", "ସଞ୍ଚିତା", "ସୁପ୍ରିୟା", "ଚନ୍ଦ୍ରମା", "ଅନୁ", "ଅନୁଭା", "ସୁରମା", "ରାଧାରାଣୀ"],
      male: ["ପ୍ରଶାନ୍ତ", "ରାଜକିଶୋର", "ପ୍ରିୟନାଥ", "ମିହିର", "ଯୋଗେଶ", "ଧନେଶ୍ୱର", "ଯାଦବ", "ମୁନ୍ନା"],
      fullFemale: ["ସୋଫିଆ ମହାରଣା", "ଲକ୍ଷ୍ମୀପ୍ରିୟା ରାଉତ", "ରଞ୍ଜିତା ମହାଳିକ", "ଏଲିନା ରାଉତରାୟ", "ବୀଣା ଲାଲ", "ବୈଶାଳୀ ପମ", "ଛବି ଆଚାର୍ଯ୍ୟ", "ବିଜୟିନୀ ସିହ୍ନା"],
      fullMale: ["ଜଗଦାନନ୍ଦ ତିରିୟା", "ସଚ୍ଚି ବାର୍ଲା", "ମହେଶ ଶତପଥୀ", "ଶଶି ପାଣି", "ସୁବାଷ ମୁସୀର", "ବନବାସୀ ପାଲ", "କୁନା ମିଞ୍ଜ୍", "ଶୁକଦେବ ଶର୍ମା"],
    },
  },
  tamil: {
    names: {
      female: ["ஏழிசைச்சுடர்", "அக்ஷிதா", "அஜந்தா", "ஸ்ராவந்தி", "நளாயினி", "ஷர்மிஸ்தா", "நவீனா", "ரீனா"],
      male: ["சசிகுமார்", "ஷைலேஷ்", "வள்ளிமணாளன்", "உதாங்கன்", "சசி", "சகுந்தன்", "மணிக்கோ", "ரகு"],
      fullFemale: ["ஸபீனா அகல்விழி", "வஞ்சிக்கொடி உதயச்சல்", "ஸரளா ஷிபானி", "ரக்ஷிதா ஆஞ்சல்", "ரஞ்சிதம் தங்கேஷ்வரன்", "ஏழிசைத்தென்றல் ஹர்ஷினி", "அக்னேயி மங்களா", "யாளினி நர்மதா"],
      fullMale: ["நன்னாயகம் ஸ்ரீலா", "இசைமுதல்வன் ஏழிசைக்கலை", "தணிகைமணி மணிமார்பன்", "ரவி ராஜ்குமார்", "பக்தவச்சலம் யாழிசை", "தணிகேவேலன் அக்ஷரா", "ராபர்ட் நட்புச்செல்வன்", "ரஷஷுத் உயிரோவியம்"],
    },
  },
  nepali: {
    names: {
      female: ["डोल्मा", "अमृता", "अर्चना", "सुरेन्‍द्रा", "महावती", "सरोज", "मिङमर", "शिलु"],
      male: ["निर्मेश", "सम्पुर्ण", "शेलेन्‍द्र", "केशव", "निर्भय", "नारायण", "राजीव", "रुपेश"],
      fullFemale: ["सावित्री गुरुङ", "श्रद्धा मानन्धर", "सिरु मानन्धर", "विनिता गडतौला", "विमला मानन्धर", "तुलसी सिंह", "अपर्णा उपाध्याय", "लक्ष्मी शाक्य"],
      fullMale: ["मदन किराँत", "काजि प्‍याकुरेल", "बिकाश अधिकारी", "लिटन जैन", "मेघ पाण्डे", "बल्लु डंगोल", "विष्णु राणा", "विकास श्रेष्‍ठ"],
    },
  },
  sinhalese: {
    names: {
      female: ["වත්සලා", "රොෂානි", "ශ්‍රීමාලී", "වසන්ති", "හිමාලි", "කෙත්මිණි", "අමරා", "අයන්තිකා"],
      male: ["සාගර", "මිල්ටන්", "නදුන්", "චමින්ද", "දෙනුවන්", "හිරාන්", "දිනේන්ද්‍ර", "දීප්ත"],
      fullFemale: ["හසන්තිකා ජයසූරිය", "ප්‍රමෝදා රාජපක්ෂ", "විනූෂි රාජපක්ෂ", "සචිනි සිල්වා", "මර්සි විජේරත්න", "ප්‍රමෝද්‍යා කුලතුංග", "මර්සි රණසිංහ", "මාධවී රණසිංහ"],
      fullMale: ["ගිහාන් ජයලත්", "මහිම අතපත්තු", "වාසල මෙන්ඩිස්", "රුවන් සිල්වා", "හිමාල් ගුණසේකර", "ඔල්බන් වීරසිංහ", "ජිනදාස රත්නායක", "බුද්ධික වීරසිංහ"],
    },
  },
  bangladeshi: {
    names: {
      female: ["প্রিয়তি", "অহনা", "অন্তরা", "জোবায়দা", "সুরভি", "আক্তারা", "বিদ্যা", "মাধু"],
      male: ["শাওন", "মৃত্যুঞ্জয়", "বিরাট", "রায়হান", "সাবের", "ইমতিয়াজ", "আবু", "মৃনাল"],
      fullFemale: ["কবিতা উদ্দিন", "ঈশানি মিঞা", "ঈশানি বন্দোপাধ্যায়", "প্রিয়তি তালুকদার", "আশ্বিনী চট্টোপাধ্যায়", "প্রিয়তি হোসাইন", "আরুণি জাহান", "সুমাইয়া মিঞা"],
      fullMale: ["আজাদ আবদুল্লাহ", "অশোক আওয়াল", "এনামুল রাও", "মুশফিক মিঞা", "সৌমিক চন্দ্র", "অজিত মজুমদার", "মনোজ যাদব", "আসাদ বোস"],
    },
  },
  taiwanese: {
    names: {
      female: ["Pao-chu", "Hsiu-yun", "I-ting", "Hui-chen", "Shu-fen", "Pin-yen", "Li-ling", "Ya-hui"],
      male: ["Chin-lung", "Kuo-hua", "I-hsiung", "Chih-hung", "Chien-hua", "Kuan-lin", "Hsin-hung", "Chun-hsien"],
      fullFemale: ["Chen Shu-ling", "Hsia Li-yu", "Hsiao Li-chen", "Tang Mei-chen", "Lin Shu-chuan", "Kao Mei-yun", "Lin Li-ching", "Liao Yu-mei"],
      fullMale: ["Lin Yu-hsiang", "Kao Chia-ming", "Tseng Ming-che", "Chen Yu-en", "Chou Ming-te", "Lin Chun-hung", "Chen Chih-wen", "Tsai Pai-hung"],
    },
    original: {
      female: ["怡婷", "春美", "麗玲", "心怡", "淑芬", "詠晴", "宜蓁", "雅惠"],
      male: ["金龍", "國華", "建銘", "志宏", "信宏", "建華", "冠霖", "俊賢"],
      fullFemale: ["林美雲", "邵寶珠", "羅麗珍", "程美英", "李秀英", "朱美雲", "張秀珠", "曾淑慧"],
      fullMale: ["張建成", "簡俊雄", "曾榮華", "陳宸睿", "徐明德", "李俊宏", "林文章", "劉政宏"],
    },
  },
  thai: {
    names: {
      female: ["Tunradee", "Peem", "Kodchaporn", "Jitrin", "Puntira", "Pawan", "Teetat", "Phenphitcha"],
      male: ["Pakjira", "Phenphitcha", "Teetat", "Pak", "Yada", "Pintusorn", "Prames", "Wassaya"],
      fullFemale: ["Prames Chomsri", "Tunradee Prachayaroch", "Chanikan Wasunun", "Tunradee Prakalpawong", "Chawin Sittisaowapak", "Wassaya Prayoonhong", "Todsawun Permchart", "Supasita Wimolnot"],
      fullMale: ["Pintusorn Wannapaitoonsri", "Jitrin Prakalpawong", "Jitrin Pasuk", "Chanikan Pianduangsri", "Chanya Neerachapong", "Pachongruk Chaisatit", "Pitipat Prayoonhong", "Darin Sorattanachai"],
    },
    original: {
      female: ["เมษา", "มนัญชยา", "ลัดดา", "สุธินันท์", "ยุภา", "สิริกานต์", "หฤทัย", "ชลิดา"],
      male: ["กวีฉัฏฐ", "กิติชัย", "อชิตะวีร์", "เลิศเดช", "พัชรพร", "ธนวันต์", "ปัตถพงษ์", "เอกชัย"],
      fullFemale: ["ปภาวรินทร์ ทองสินธุ์", "สุภาลินี เพียยา", "ณัฐติญา ทองลาภ", "ประจิน นิระหานี", "ประจิน แนวพนิช", "พีรภัทร์ ไทนิยม", "พรเบญญา สงประเสริฐ", "ประภัทร์สรณ์ เช้าวันดี"],
      fullMale: ["ผดุงชาติ ศรีสัตย์", "นิรุตต์ ธรรมนิยม", "เนติลักษณ์ ติระคมน์", "เฉลิมรัฐ แหยมศิริ", "ราชพฤกษ์ บุนยะศัพท์", "ฮาฟิต สาระพันธ์", "อับดุลเลาะห์ ขอหมั่นกลาง", "สมปอง ถิรสวัสดิ์"],
    },
  },
  vietnamese: {
    names: {
      female: ["Dương", "Duyên", "Yến", "Ánh", "Xuân", "Lan", "Ngọc", "Chi"],
      male: ["Anh", "Huy", "Thành", "Trung", "Tùng", "Bảo", "Vũ", "Quang"],
      fullFemale: ["Đặng Chi", "Lê Mai", "Nguyễn Duyên", "Đặng Vi", "Mai Yến", "Lê Lan", "Bùi Yến", "Dương Duyên"],
      fullMale: ["Vũ Châu", "Dương Tùng", "Vũ Khoa", "Bùi Vũ", "Dương Trọng", "Dương Châu", "Đặng Tú", "Đặng Vũ"],
    },
  },
  indonesian: {
    names: {
      female: ["Sari", "Rina", "Shakila", "Zahra", "Siska", "Yulia", "Eka", "Anita"],
      male: ["Akarsana", "Tirta", "Margana", "Jatmiko", "Endra", "Ibrani", "Enteng", "Wasis"],
      fullFemale: ["Kania Safitri", "Zamira Mulyani", "Laila Suryatmi", "Sadina Suryatmi", "Tania Zulaika", "Michelle Yuniar", "Latika Haryanti", "Michelle Rahimah"],
      fullMale: ["Jayeng Nashiruddin", "Dimas Hutagalung", "Yoga Saragih", "Prabawa Ardianto", "Prayitna Natsir", "Najam Santoso", "Warsita Hidayat", "Candra Prayoga"],
    },
  },
  kenyan: {
    names: {
      female: ["Stella", "Marion", "Salome", "Priscilla", "Mary", "Morine", "Judy", "Lilian"],
      male: ["Charles", "Martin", "Dan", "Emmanuel", "Robert", "Hillary", "Odhiambo", "Amos"],
      fullFemale: ["Lydia Chepkoech", "Cynthia Atieno", "Nelly Muchemi", "Carren Kombo", "Mariam Ndoro", "Elizabeth Langat", "Catherine Opondo", "Joan Kibet"],
      fullMale: ["Mark Wambugu", "Nicholas Simiyu", "Julius Muthama", "Samson Gatwiri", "Kiarie Kamau", "Mwangi Mutwiri", "David Rotich", "Gabriel Akinyi"],
    },
  },
  nigerian: {
    names: {
      female: ["Faith", "Elizabeth", "Mary", "Comfort", "Esther", "Agnes", "Gloria", "Sarah"],
      male: ["Andrew", "Philip", "Nathaniel", "Stephen", "Peter", "Joshua", "Benjamin", "Daniel"],
      fullFemale: ["Elizabeth Oyekan", "Mary Nnamani", "Ruth Eze", "Elizabeth Oshodi", "Charity Adetokunbo", "Angela Oshodi", "Comfort Balogun", "Ruth Ekwueme"],
      fullMale: ["Paul Balogun", "Peter Ojo", "Cornelius Oshodi", "Benjamin Oshodi", "Samuel Nnamani", "Peter Ogunleye", "Peter Abiola", "Emmanuel Oshodi"],
    },
  },
  hausa: {
    names: {
      female: ["Gambo", "Hadiza", "Zainab", "Habiba", "Rabi", "Safiya", "Halima", "Sa’adatu"],
      male: ["Mahmud", "Nasiru", "Tanimu", "Umar", "Sani", "Usman", "Habibu", "Shehu"],
      fullFemale: ["Hadiza Isah", "Zainab Ali", "Hafsat Danjuma", "Hadiza Idris", "Bilkisu Shehu", "Aminatu Idris", "Habiba Suleiman", "Hafsat Kabir"],
      fullMale: ["Haruna Suleiman", "Sani Mustapha", "Ahmad Idris", "Habibu Idris", "Ibrahim Ali", "Sani Tukur", "Sani Zubairu", "Musa Idris"],
    },
  },
  igbo: {
    names: {
      female: ["Somadina", "Amarachi", "Adaeze", "Chizoba", "Nneka", "Nkiruka", "Chidimma", "Chinelo"],
      male: ["Somtochukwu", "Chukwuemeka", "Okechukwu", "Uchenna", "Ifeanyi", "Nonso", "Ifechukwu", "Ikenna"],
      fullFemale: ["Amarachi Okoro", "Adaeze Anyanwu", "Kosisochukwu Okeke", "Amarachi Njoku", "Ujunwa Udeh", "Ozioma Njoku", "Chizoba Iwu", "Kosisochukwu Madu"],
      fullMale: ["Chibuzo Iwu", "Ifeanyi Ihejirika", "Chijioke Njoku", "Ifechukwu Njoku", "Emeka Anyanwu", "Ifeanyi Onwuka", "Ifeanyi Onoh", "Obinna Njoku"],
    },
  },
  yoruba: {
    names: {
      female: ["Wuraola", "Subomi", "Yejide", "Awero", "Abeni", "Abosede", "Yetunde", "Omolara"],
      male: ["Babawale", "Leke", "Ishola", "Keji", "Akinlabi", "Toki", "Oluwafemi", "Juwon"],
      fullFemale: ["Adunni Ogunbo", "Mosinmileoluwa Ojo", "Mosinmileoluwa Bamiloye", "Awero Omotoso", "Abebi Kolade", "Oyenike Ajayi", "Awero Ojua", "Mojisoluwa Salami"],
      fullMale: ["Inioluwa Olusanya", "Oladare Ogunwobi", "Babasola Salami", "Oluwamumibori Oyetoro", "Temidayo Ogunbamigbe", "Damife Fajimi", "Adeniyi Ogindan", "Osunleke Ogunyeye"],
    },
  },
  ghanaian: {
    names: {
      female: ["Emily", "Afia", "Akos", "Sheila", "Julie", "Roselyn", "Olivia", "Rachael"],
      male: ["Russell", "Phillip", "Dennis", "Jake", "Jack", "Lawrence", "Mathew", "Karl"],
      fullFemale: ["Sandra Kyerewaa", "Paula Akoto", "Sandra Dwamena", "Stephanie Fofie", "Jessica Ampadu", "Adwoa Danso", "Yvonne Amoako", "Emma Ntim"],
      fullMale: ["Gordon Opuku", "Isaac Mensa", "Philip Duah", "Jonathan Otuo", "Elliot Opuku", "Kevin Ofosu", "Kyle Yawson", "Jeremy Asamoah"],
    },
  },
  swahili: {
    names: {
      female: ["Hashiki", "Akumu", "Amani", "Shawana", "Kweli", "Reshoni", "Nigesa", "Nyoni"],
      male: ["Zahur", "Usiku", "Eliakimu", "Kijani", "Kiburi", "Risasi", "Safari", "Mulele"],
      fullFemale: ["Sarabi Wanijiku", "Nyasi Magombo", "Sarabi Kiprono", "Sifa Kiprono", "Kijana Sinema", "Adimu Kipkirui", "Umande Sayyid", "Hatima Auma"],
      fullMale: ["Jumaane Kipsang", "Nwabudike Ahmed", "Kurunzi Ochieng", "Shida Ouma", "Sadaka Omondi", "Issack Onyango", "Bahari Njeri", "Pambe Adan"],
    },
  },
  zulu: {
    names: {
      female: ["Simphiwe", "Sihawukele", "Thabisile", "Thuthukile", "Thembisile", "Zibuyile", "Khanyisile", "Bhekisisa"],
      male: ["Andile", "Vusumuzi", "Sibonelo", "Mzamo", "Mandla", "Mthokozisi", "Mlungisi", "Thando"],
      fullFemale: ["Thembile Luthuli", "Nomvula Mjoli", "Siphesihle Mjwara", "Thalente Ndlala", "Nothando Msani", "Nomusa Gambu", "Nothando Mdonswa", "Nozibusiso Nenzi"],
      fullMale: ["Lwandile Jobe", "Sandile Vunisa", "Zenzele Bhungane", "Sphiwe Mbuyazi", "Siyabonga Ndlandla", "Langalibalele Jiyane", "Mzamo Mbhobho", "Siyabonga Mgobhozi"],
    },
  },
  canadian_french: {
    names: {
      female: ["Mathilde", "Marie", "Noémie", "Valérie", "Mélanie", "Thérèse", "Céline", "Alex"],
      male: ["André", "Rémy", "Jonathan", "Patrick", "Michel", "Nicolas", "Gilles", "Sébastien"],
      fullFemale: ["Joséphine Lalonde", "Henriette Dubé", "Joséphine Piché", "Frédérique Rioux", "Frédérique Mercier", "Céline Prévost", "Maude Plourde", "Alexandra Godin"],
      fullMale: ["Marc St-Onge", "Sébastien Boily", "Éric Bernier", "Richard Robert", "Mathieu Laplante", "René Tardif", "Jean Cormier", "Théodore Denis"],
    },
  },
  argentinian: {
    names: {
      female: ["Mora", "Antonella", "Ana Paula", "Giuliana", "Martina", "Carmela", "Lucía", "Emilia"],
      male: ["Santiago", "Benicio", "Bautista Benjamin", "Felipe", "Agustin", "Pedro", "Ignacio", "Lautaro"],
      fullFemale: ["Delfina Rios", "Alma Jazmin Maidana", "Maria Emilia Muñoz", "Uma Fernandez", "Josefina Alvarez", "Sofia Belen Herrera", "Emilia Castro", "Lucía Benitez"],
      fullMale: ["Santiago Flores", "Joaquín Aguirre", "Tiziano Martin", "Santino Romero", "Matias Rodriguez", "Francisco Peralta", "Felipe Mendoza", "Lorenzo Lopez"],
    },
  },
  chilean: {
    names: {
      female: ["Isabella", "Raquel", "Adriana", "Rossana", "María", "Anna", "Lucía", "Margarita"],
      male: ["Pedro", "Daniel", "Thomas", "Manuel", "Martín", "Vicente", "Rodrigo", "Héctor"],
      fullFemale: ["Carolina Arancibia Paz", "Natalie Suárez Moraga", "Janet Sepúlveda Núñez", "Mónica Robles Godoy", "Carmen Paredes Pacheco", "Teresa Sánchez Olivares", "Marina Medina Ríos", "Helena Soto Vergara"],
      fullMale: ["Hernán Pérez Herrera", "Esteban Ramírez Barahona", "Mario Hernández Sierra", "Rodrigo San Martín Sánchez", "Arturo Hidalgo Díaz", "Hans Loyola Miranda", "Joaquín Mellado Garrido", "Bruno Gajardo Rebolledo"],
    },
  },
  colombian: {
    names: {
      female: ["Eugenia", "Johanna", "Yolanda", "Mayra", "María", "Emilse", "Paula", "Marcela"],
      male: ["Fernando", "Jhon", "Edinson", "Alberto", "Diego", "Sebastián", "Miguel", "Manuel"],
      fullFemale: ["Rosa Sánchez Trujillo", "Emilce Saavedra Guevara", "Consuelo Monroy Sánchez", "Claudia Flórez Cifuentes", "Leidy Ortiz Cortés", "Paula Mendoza Ortiz", "Laura Vera Zapata", "Paula Tamayo López"],
      fullMale: ["Javier Pacheco García", "Alexander Duarte Ramírez", "Mateo Ortega Pérez", "Silvio Mosquera Hurtado", "Fernando Perdomo Beltrán", "Andrés Lara Leal", "Eduardo Vásquez Salas", "Alejandro Mesa Barrios"],
    },
  },
  new_zealander: {
    names: {
      female: ["Mary", "Natasha", "Megan", "Stacey", "Alison", "Zoe", "Melanie", "Emma"],
      male: ["Edward", "James", "Shane", "Daniel", "Lachlan", "John", "Isaac", "Jack"],
      fullFemale: ["Charlotte May", "Yvonne Shannon", "Rebecca Barr", "Tracy Simpson", "Hayley Gill", "Sally Chapman", "Emily Simmons", "Melissa Davidson"],
      fullMale: ["Dylan Currie", "Robert Cresswell", "Michael Enright", "Blake Larsen", "Nicholas Thompson", "Glen Patterson", "Craig Banks", "Jonathan Evans"],
    },
  },
};
