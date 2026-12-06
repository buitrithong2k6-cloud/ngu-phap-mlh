import type { TopicPack } from '../types/grammar';

export const samplePack: TopicPack = {
  topicId: 'mlh-sample-core',
  topicTitle: 'Chuyên đề mẫu: Thì, Hòa hợp chủ-vị & Câu điều kiện (Mai Lan Hương)',
  description:
    'Bộ đề mẫu gồm 6 câu hỏi chọn lọc từ giáo trình Ngữ pháp tiếng Anh (Mai Lan Hương – Nguyễn Thanh Loan), bao phủ đầy đủ 3 dạng: trắc nghiệm, điền khuyết nhiều ô trống và viết lại câu.',
  importedAt: 1733400000000,
  questions: [
    {
      id: 'mlh-q1',
      section: '1. Thì động từ (Verb Tenses)',
      type: 'mcq',
      prompt: 'Look! That man ________ to open the door of your car.',
      options: [
        { id: 'A', text: 'try' },
        { id: 'B', text: 'tried' },
        { id: 'C', text: 'is trying' },
        { id: 'D', text: 'has tried' },
      ],
      correctOptionId: 'C',
      optionExplanations: {
        A: 'Sai: "try" là động từ nguyên mẫu (hoặc hiện tại đơn), không phù hợp với hành động đang diễn ra ngay lúc nói và chủ ngữ số ít "That man".',
        B: 'Sai: "tried" là thì quá khứ đơn, dùng cho hành động đã chấm dứt trong quá khứ, trái với tín hiệu "Look!".',
        C: 'Đúng: Tín hiệu "Look!" (Nhìn kìa!) báo hiệu hành động đang xảy ra ngay tại thời điểm nói, nên chia thì hiện tại tiếp diễn "is trying" với chủ ngữ số ít "That man".',
        D: 'Sai: "has tried" là thì hiện tại hoàn thành, diễn tả kinh nghiệm hoặc hành động kéo dài đến hiện tại chứ không nhấn mạnh sự việc đang diễn ra trước mắt.',
      },
      explanation:
        'Công thức Hiện tại tiếp diễn: S + am/is/are + V-ing. Dấu hiệu nhận biết: các từ cảm thán thu hút sự chú ý ngay lúc nói như Look!, Listen!, Be careful!.',
    },
    {
      id: 'mlh-q2',
      section: '2. Lượng từ (Quantifiers)',
      type: 'mcq',
      prompt: 'Chọn từ đúng trong ngoặc: She didn’t have (many / much) ________ time to finish the report before the deadline.',
      options: [
        { id: 'A', text: 'many' },
        { id: 'B', text: 'much' },
      ],
      correctOptionId: 'B',
      optionExplanations: {
        A: 'Sai: "many" chỉ đi với danh từ đếm được số nhiều (như books, friends), không dùng trước danh từ không đếm được "time" (thời gian).',
        B: 'Đúng: "time" (thời gian nói chung) là danh từ không đếm được và câu ở thể phủ định ("didn’t have"), nên dùng "much".',
      },
      explanation:
        'Quy tắc lượng từ: many + danh từ đếm được số nhiều; much + danh từ không đếm được (thường dùng trong câu phủ định và nghi vấn).',
    },
    {
      id: 'mlh-q3',
      section: '3. Hòa hợp giữa chủ ngữ và động từ (Subject-Verb Agreement)',
      type: 'mcq',
      prompt: 'Neither the teacher nor the students ________ satisfied with the noisy classroom.',
      options: [
        { id: 'A', text: 'is' },
        { id: 'B', text: 'are' },
        { id: 'C', text: 'was' },
        { id: 'D', text: 'has been' },
      ],
      correctOptionId: 'B',
      optionExplanations: {
        A: 'Sai: Với cấu trúc "Neither A nor B", động từ chia theo chủ ngữ gần nhất (B = "the students", số nhiều), không chia theo "the teacher".',
        B: 'Đúng: "the students" là danh từ số nhiều đứng ngay trước động từ, nên chia động từ số nhiều "are".',
        C: 'Sai: "was" là động từ số ít (quá khứ), không hợp với chủ ngữ số nhiều "the students".',
        D: 'Sai: "has been" là động từ chia ở ngôi thứ ba số ít, không phù hợp với "the students".',
      },
      explanation:
        'Cấu trúc Neither S1 nor S2 + V (chia theo S2) / Either S1 or S2 + V (chia theo S2). Ở đây S2 là "the students" (số nhiều) nên dùng "are".',
    },
    {
      id: 'mlh-q4',
      section: '4. Phối hợp thì (Sequence of Tenses)',
      type: 'fill_blank',
      prompt: 'I {{1}} (do) an exercise on the present tenses at this moment and I {{2}} (think) that I know how to use it now.',
      blanks: [
        {
          index: 1,
          acceptedAnswers: ['am doing', "'m doing"],
        },
        {
          index: 2,
          acceptedAnswers: ['think'],
        },
      ],
      explanation:
        'Ô trống 1: Có trạng ngữ "at this moment" (ngay lúc này) nên chia hiện tại tiếp diễn ("am doing"). Ô trống 2: Động từ chỉ nhận thức/suy nghĩ "think" (mang nghĩa tin rằng/cho rằng) là stative verb, không chia tiếp diễn mà chia hiện tại đơn ("think").',
    },
    {
      id: 'mlh-q5',
      section: '4. Phối hợp thì (Sequence of Tenses)',
      type: 'fill_blank',
      prompt: 'When I {{1}} (arrive) at the station yesterday, the train {{2}} (leave) ten minutes earlier.',
      blanks: [
        {
          index: 1,
          acceptedAnswers: ['arrived'],
        },
        {
          index: 2,
          acceptedAnswers: ['had left'],
        },
      ],
      explanation:
        'Trong quá khứ, hành động xảy ra trước một hành động khác dùng thì Quá khứ hoàn thành ("had left"), còn hành động xảy ra sau dùng Quá khứ đơn ("arrived").',
    },
    {
      id: 'mlh-q6',
      section: '5. Câu điều kiện với Unless (Conditional Sentences)',
      type: 'rewrite',
      prompt: 'Viết lại câu sau bắt đầu bằng "Unless":\nIf you don’t study harder, you won’t pass the final exam.',
      acceptedAnswers: [
        'unless you study harder, you will not pass the final exam',
        "unless you study harder, you won't pass the final exam",
        'unless you study harder you will not pass the final exam',
      ],
      explanation:
        'Công thức chuyển đổi: Unless = If ... not (Trừ phi / Nếu không). Mệnh đề sau Unless dùng động từ ở thể khẳng định ("study harder"), giữ nguyên thì hiện tại đơn và giữ nguyên mệnh đề chính ("you won’t / will not pass the final exam").',
    },
  ],
};
