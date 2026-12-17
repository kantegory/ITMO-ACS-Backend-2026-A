import amqp from 'amqplib';

let connection: Promise<amqp.ChannelModel> | undefined;
let channel: Promise<amqp.ConfirmChannel> | undefined;

export function getConnection(): Promise<amqp.ChannelModel> {
  connection ??= amqp.connect(process.env.RABBITMQ_URL || 'amqp://localhost:5672', {
    timeout: 5000,
  }).then((model) => {
    model.on('error', (error) => console.error('RabbitMQ connection error:', error.message));
    model.on('close', () => {
      console.error('RabbitMQ connection closed. Restarting to restore subscriptions.');
      process.exit(1);
    });
    return model;
  });
  return connection;
}

export function getChannel(): Promise<amqp.ConfirmChannel> {
  channel ??= getConnection().then(async (model) => {
    const confirmed = await model.createConfirmChannel();
    confirmed.on('error', (error) => console.error('RabbitMQ channel error:', error.message));
    confirmed.on('close', () => {
      console.error('RabbitMQ channel closed. Restarting to restore subscriptions.');
      process.exit(1);
    });
    return confirmed;
  });
  return channel;
}
